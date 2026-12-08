import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';

import { loadSpecimenFonts } from '@/utils/load-specimen-fonts';
import { loadPreviewStylesheet } from '@/utils/preview-stylesheet';
import {
	createRegistryCodepointMatcher,
	isRegistryTextSupported,
} from '@/utils/registry';

type PreviewStatus = 'loading' | 'ready' | 'fallback-ready' | 'unavailable';

interface FontPreviewOptions {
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
}

const defaultWeights = [400];

export const useFontPreview = ({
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
	const key = JSON.stringify([fonts, stylesheetHref]);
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
		await loadSpecimenFonts(fonts, text);
		const faces = [...document.fonts].filter(
			(face) =>
				face.status === 'loaded' &&
				face.family.replace(/^(['"])(.*)\1$/, '$2') === family,
		);
		if (stylesheetHref && text.trim() && !faces.length) {
			throw new Error('Preview font did not load');
		}
		if (checkCoverage) {
			const matches = faces.map(createRegistryCodepointMatcher);
			if (
				!isRegistryTextSupported(text, (cp) =>
					matches.some((match) => match(cp)),
				)
			) {
				throw new Error('Preview text is outside the package CSS ranges');
			}
		}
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
		const settle = (status: PreviewStatus) => {
			if (!controller.signal.aborted) {
				setResult({ key, status });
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
				if (!controller.signal.aborted && !recovering) {
					await loadFonts();
					if (!recovering) {
						clearTimeout(timer);
						settle('ready');
					}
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
		if (status !== 'ready' || coverageText === undefined) {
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
	}, [status, coverageText]);

	return status;
};
