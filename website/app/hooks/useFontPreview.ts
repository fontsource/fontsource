import { UnicodeSet } from '@ayuhito/unicode-set';
import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';

import { loadPreviewStylesheet } from '@/utils/preview-stylesheet';
import {
	getCharacterCoverage,
	isRegistryTextSupported,
} from '@/utils/registry';

type PreviewStatus = 'loading' | 'ready' | 'fallback-ready' | 'unavailable';

interface FontPreviewOptions {
	attempt?: number;
	family: string;
	text?: string;
	stylesheetHref?: string;
	enabled?: boolean;
	weights?: number[];
	style?: string;
	loadFallback?: (signal: AbortSignal) => Promise<FontFace>;
	checkCoverage?: boolean;
}

interface FontPreviewResult {
	key: string;
	status: PreviewStatus;
	checkedText?: string;
}

const defaultWeights = [400];
let measurementContext: CanvasRenderingContext2D | null;

async function loadPreviewFaces(family: string, fonts: string[], text: string) {
	// Normal CSS matching requests only the faces needed for these glyphs;
	// FontFaceSet.load also requests unused faces with overlapping ranges.
	measurementContext ??= document.createElement('canvas').getContext('2d');
	if (!measurementContext) {
		throw new Error('Unable to measure font preview');
	}
	for (const font of fonts) {
		measurementContext.font = font;
		measurementContext.measureText(text);
	}

	// document.fonts.ready would block cached previews on unrelated downloads.
	const faces = [...document.fonts].filter(
		(face) =>
			face.status !== 'unloaded' &&
			face.family.replace(/^(['"])(.*)\1$/, '$2') === family,
	);
	const loading = faces.filter((face) => face.status === 'loading');
	await Promise.allSettled(loading.map((face) => face.loaded));
	return faces.filter((face) => face.status === 'loaded');
}

export const useFontPreview = ({
	attempt = 0,
	family,
	text = 'BESbswy',
	stylesheetHref,
	enabled = true,
	weights = defaultWeights,
	style = 'normal',
	loadFallback,
	checkCoverage = false,
}: FontPreviewOptions): PreviewStatus => {
	const fonts = useMemo(
		() =>
			(weights.length ? weights : defaultWeights).map(
				(weight) => `${style} ${weight} 100px ${JSON.stringify(family)}`,
			),
		[family, weights, style],
	);
	const key = JSON.stringify([fonts, stylesheetHref, attempt]);
	const [result, setResult] = useState<FontPreviewResult>();
	const recoverPreview = useRef<() => void>(undefined);
	const status = result?.key === key ? result.status : 'loading';
	const coverageText = checkCoverage ? text : undefined;

	// Once requested, finish loading even if the card leaves the viewport.
	const [shouldLoad, setShouldLoad] = useState(enabled);
	if (enabled && !shouldLoad) {
		setShouldLoad(true);
	}

	// Read the latest text when CSS arrives without restarting the load on edits.
	const loadFonts = useEffectEvent(async () => {
		const faces = await loadPreviewFaces(family, fonts, text);
		if (stylesheetHref && text.trim() && !faces.length) {
			throw new Error('Preview font did not load');
		}
		if (!checkCoverage) {
			return;
		}
		const coverage = UnicodeSet.unionAll(faces.map(getCharacterCoverage));
		if (!isRegistryTextSupported(text, coverage)) {
			throw new Error('Preview text is outside the package CSS ranges');
		}
		return text;
	});
	const loadFallbackFont = useEffectEvent((signal: AbortSignal) =>
		loadFallback?.(signal),
	);

	useEffect(() => {
		if (!shouldLoad) {
			return;
		}

		const controller = new AbortController();
		let fallback: FontFace | undefined;
		const settle = (status: PreviewStatus, checkedText?: string) => {
			if (!controller.signal.aborted) {
				setResult({ key, status, checkedText });
			}
		};

		const errorStatus = stylesheetHref ? 'unavailable' : 'ready';
		let recovering = false;
		let timer: ReturnType<typeof setTimeout>;
		const recover = async () => {
			if (recovering || controller.signal.aborted) {
				return;
			}
			recovering = true;
			clearTimeout(timer);
			timer = setTimeout(() => settle(errorStatus), 15_000);
			try {
				fallback = await loadFallbackFont(controller.signal);
				if (fallback && !controller.signal.aborted) {
					document.fonts.add(fallback);
					settle('fallback-ready');
				} else {
					settle(errorStatus);
				}
			} catch {
				settle(errorStatus);
			} finally {
				clearTimeout(timer);
			}
		};
		recoverPreview.current = () => void recover();
		timer = setTimeout(recoverPreview.current, 15_000);

		const load = async () => {
			try {
				if (stylesheetHref) {
					await loadPreviewStylesheet(stylesheetHref);
				}
				if (controller.signal.aborted || recovering) {
					return;
				}
				const checkedText = await loadFonts();
				if (!recovering) {
					clearTimeout(timer);
					settle('ready', checkedText);
				}
			} catch {
				void recover();
			}
		};

		void load();

		return () => {
			recoverPreview.current = undefined;
			controller.abort();
			clearTimeout(timer);
			if (fallback) {
				document.fonts.delete(fallback);
			}
		};
	}, [shouldLoad, key, stylesheetHref]);

	// Keep the visible preview while checking edits. Once the full-coverage
	// registry face is active, edits don't need another package check.
	useEffect(() => {
		if (
			status !== 'ready' ||
			coverageText === undefined ||
			result?.checkedText === coverageText
		) {
			return;
		}
		let cancelled = false;
		void loadFonts().catch(() => {
			if (!cancelled) {
				recoverPreview.current?.();
			}
		});
		return () => {
			cancelled = true;
		};
	}, [status, coverageText, result?.checkedText]);

	return status;
};
