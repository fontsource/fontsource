import type {
	GetFontResponse,
	GetPreparedArtifactResponse,
} from '@fontsource-utils/api';
import {
	type CSSFontFace,
	determineAxisKey,
	renderFontFaceRule,
} from '@fontsource-utils/core/css';

import { sourceUrl } from './cdn';
import type { FontPageMetadata } from './font-package';
import { getFontDisplayName } from './font-summary';
import {
	getCharacterCoverage,
	type RegistryFamily,
	type RegistrySource,
} from './registry';

type FontPreviewIdentity = Pick<GetFontResponse, 'family' | 'id' | 'variable'>;

interface PreviewLanguage {
	language: string;
	script: string;
}

export const registrySourcePreviewFamily = 'Fontsource Registry Preview';

export const getRegistrySourcePreviewFamily = (
	source: RegistrySource,
	subset?: string,
) =>
	`${registrySourcePreviewFamily} ${source.sha256.slice(0, 12)}${subset ? ' Latin' : ''}`;

export const getPreviewLanguageTag = (language?: PreviewLanguage) =>
	language ? `${language.language}-${language.script}` : undefined;

export const getFontPreviewFamily = (
	metadata: FontPreviewIdentity,
	variableAvailable = metadata.variable,
) => (variableAvailable ? `${metadata.family} Variable` : metadata.family);

export const getDefaultRegistryPreviewSource = (registry: RegistryFamily) =>
	registry.sources.find(({ sha256 }) => sha256 === registry.previewSource);

export const getFamilyWeightLabel = (
	{
		variable,
		weights,
		weightRange,
	}: Pick<FontPageMetadata, 'variable' | 'weights' | 'weightRange'>,
	weight?: RegistrySource['weight'],
) => {
	if (variable && weightRange) {
		return `Weights ${weightRange}`;
	}
	if (variable && typeof weight === 'object') {
		return `Weights ${weight.min}–${weight.max}`;
	}
	return `${weights.length} ${weights.length === 1 ? 'weight' : 'weights'}`;
};

type PreviewFace = Pick<
	GetPreparedArtifactResponse['manifest']['faces'][number],
	'sources' | 'unicodeRange' | 'axisKey' | 'weight' | 'style' | 'variantStyle'
>;
type PreviewOutline = Pick<CSSFontFace, 'sources' | 'unicodeRange'>;
type PreviewSource = RegistrySource & {
	latinPreview?: string;
	previewSources?: CSSFontFace['sources'];
	outlines?: PreviewOutline[];
};

function originalSources(source: RegistrySource) {
	const files: CSSFontFace['sources'][number][] = [
		{
			url: sourceUrl(source.sha256),
			format: source.format === 'ttf' ? 'truetype' : 'opentype',
		},
	];
	// API, snapshot, and website releases can overlap during the backfill.
	if (source.previewUrl) {
		files.unshift({ url: source.previewUrl, format: 'woff2' });
	}
	return files;
}

function previewBundle<T extends PreviewFace>(
	source: RegistrySource,
	faces: T[],
) {
	// Keep all axes for the specimen controls, not just the index.css bundle.
	const axisKey =
		source.type === 'variable'
			? determineAxisKey(
					Object.fromEntries(source.axes.map((axis) => [axis.tag, axis])),
				)
			: undefined;
	const style = source.declaredVariant?.style ?? source.style;
	const weight = source.declaredVariant?.weight ?? source.weight;
	return faces.filter(
		(face) =>
			face.axisKey === axisKey &&
			(face.variantStyle ?? face.style) === style &&
			(source.type === 'variable' || face.weight === weight),
	);
}

const basicLatin = /^[ -~]*$/u;

function sameAxes(
	source: Extract<RegistrySource, { type: 'variable' }>,
	axes: GetPreparedArtifactResponse['manifest']['faces'][number]['axes'],
) {
	return (
		axes?.length === source.axes.length &&
		source.axes.every(({ tag, min, max, default: origin }) =>
			axes.some(
				(axis) =>
					axis.tag === tag &&
					axis.min === min &&
					axis.max === max &&
					axis.default === origin,
			),
		)
	);
}

// A prepared variable package can supply the whole opening specimen in one
// Latin file. Don't substitute pinned axes, slices or color alternatives.
export function withLatinPreview(
	registry: RegistryFamily,
	faces: GetPreparedArtifactResponse['manifest']['faces'],
	stylesheet: string,
) {
	const source = getDefaultRegistryPreviewSource(registry);
	if (
		source?.type !== 'variable' ||
		!source.previewUrl ||
		source.style !== 'normal' ||
		// The title and opening specimen must share a download. Families
		// with their own sample or script choice stay on the original.
		registry.symbols ||
		registry.previewContext ||
		registry.sampleText ||
		registry.primaryLanguage ||
		registry.previewSubset ||
		!basicLatin.test(getFontDisplayName(registry)) ||
		(registry.primaryScript && registry.primaryScript !== 'Latn') ||
		registry.distribution.characters.type !== 'subsets' ||
		registry.distribution.characters.defaultSubset !== 'latin'
	) {
		return registry;
	}
	const latin = previewBundle(source, faces).filter(
		(face) => face.subset === 'latin',
	);
	const [face] = latin;
	const file = face?.sources[0];
	if (
		latin.length !== 1 ||
		!face.isVariable ||
		!sameAxes(source, face.axes) ||
		!face.unicodeRange ||
		!file ||
		file.tech ||
		file.format !== 'woff2' ||
		face.sources.length !== 1 ||
		!getCharacterCoverage(face).isSupersetOf(
			getCharacterCoverage({ unicodeRange: 'U+20-7E' }),
		) ||
		!registry.distribution.variable?.some(
			(target) =>
				target.source === source.sha256 &&
				target.style === 'normal' &&
				target.axisKey === face.axisKey,
		)
	) {
		return registry;
	}
	const latinPreview = new URL(`files/${file.filename}`, stylesheet).href;
	return {
		...registry,
		sources: registry.sources.map(
			(item): PreviewSource =>
				item === source ? { ...source, latinPreview } : item,
		),
	};
}

// Never split one specimen across the subset and the full source.
export function specimenSubset(
	source: PreviewSource | undefined,
	text: string,
) {
	return source?.latinPreview && basicLatin.test(text)
		? source.latinPreview
		: undefined;
}

function selectPreviewOutlines(bundle: PreviewFace[], stylesheet: string) {
	if (!bundle.some(({ sources }) => sources[0]?.tech === 'color-COLRv1')) {
		return;
	}
	// Keep the manifest order for shared characters (notably spaces).
	const outlines: PreviewOutline[] = [];
	for (const { sources, unicodeRange } of bundle) {
		const file = sources.find((source) => !source.tech);
		if (!file) {
			return;
		}
		const url = new URL(`files/${file.filename}`, stylesheet).href;
		outlines.push({ unicodeRange, sources: [{ url, format: 'woff2' }] });
	}
	return outlines;
}

export function withColorPreview(
	registry: RegistryFamily,
	faces: PreviewFace[],
	stylesheet: string,
	outlinePreviews: readonly string[] = [],
) {
	const targets =
		registry.distribution.characters.type === 'all'
			? registry.distribution.static
			: undefined;
	const dual =
		targets?.length &&
		faces.some((face) => face.sources.some((file) => file.tech === 'color-SVG'))
			? targets
			: undefined;
	if (!dual && !outlinePreviews.length) {
		return registry;
	}

	return {
		...registry,
		sources: registry.sources.map((source): PreviewSource => {
			const useOutlines =
				source.previewUrl && outlinePreviews.includes(source.sha256);
			if (
				!useOutlines &&
				!dual?.some((target) => target.source === source.sha256)
			) {
				return source;
			}
			const bundle = previewBundle(source, faces);
			const [face] = bundle;
			// Don't preload the unqualified WOFF2 before the browser chooses a source.
			if (
				bundle.length === 1 &&
				face?.sources.some((file) => file.tech === 'color-SVG')
			) {
				const previewSources = face.sources.map(({ filename, tech }) => ({
					url: new URL(`files/${filename}`, stylesheet).href,
					format: 'woff2' as const,
					tech,
				}));
				return { ...source, previewUrl: undefined, previewSources };
			}
			const outlines = useOutlines && selectPreviewOutlines(bundle, stylesheet);
			return outlines
				? {
						...source,
						previewUrl: undefined,
						previewSources: originalSources(source),
						outlines,
					}
				: source;
		}),
	};
}

export const getRegistrySourcePreviewCSS = (
	source: PreviewSource,
	fontFamily = registrySourcePreviewFamily,
	subset?: string,
	display: 'block' | 'swap' = 'block',
) => {
	const weight =
		typeof source.weight === 'number'
			? (source.declaredVariant?.weight ?? source.weight)
			: `${source.weight.min} ${source.weight.max}`;
	try {
		const face = {
			family: fontFamily,
			style: source.declaredVariant?.style ?? source.style,
			weight,
		};
		const sources = subset
			? [{ url: subset, format: 'woff2' as const }, ...originalSources(source)]
			: (source.previewSources ?? originalSources(source));
		const css = renderFontFaceRule(
			{
				...face,
				unicodeRange: null,
				sources: sources.map((file) => ({
					...file,
					url: new URL(file.url, 'https://api.fontsource.org').href,
				})),
			},
			{ display },
		);
		if (!source.outlines) {
			return css;
		}
		const outlines = source.outlines.map((outline) =>
			renderFontFaceRule({ ...face, ...outline }, { display }),
		);
		return `${css}\n@supports not font-tech(color-COLRv1) {\n${outlines.join('\n')}\n}`;
	} catch {
		return '';
	}
};

// Package index.css only describes the default weight. Give the distributed
// faces one family so CSS can match each row and reuse the opening download.
export function getWeightPreview(
	registry: RegistryFamily,
	style: 'normal' | 'italic' = 'normal',
	attempt = 0,
) {
	// A failed FontFace stays errored. Retry under a fresh CSS family, not a new URL.
	const family = `${registrySourcePreviewFamily} ${registry.previewSource.slice(0, 12)} Weights ${style} ${attempt}`;
	const entries =
		registry.distribution.static?.filter((entry) => entry.style === style) ??
		[];
	const hashes = new Set(entries.map(({ source }) => source));
	const css = registry.sources
		.filter(({ sha256 }) => hashes.has(sha256))
		.map((source) => getRegistrySourcePreviewCSS(source, family))
		.join('\n');
	return { family, css, weights: entries.map(({ weight }) => weight) };
}

const variablePreviewEntry = (
	registry: RegistryFamily,
	style: 'normal' | 'italic',
) => {
	const entries = registry.distribution.variable?.filter(
		(entry) => entry.style === style,
	);
	return entries?.find((entry) => entry.axisKey === 'standard') ?? entries?.[0];
};

const stylePresets = [
	{ style: 'normal', weight: 400 },
	{ style: 'normal', weight: 600 },
	{ style: 'normal', weight: 700 },
	{ style: 'italic', weight: 400 },
] as const;

// The editor can fall back to a nearby weight; named styles must be exact.
export const getPreviewStylePresets = (
	registry: RegistryFamily,
	metadata: Pick<FontPageMetadata, 'variable' | 'styles' | 'weights'>,
) =>
	stylePresets.filter(({ style, weight }) => {
		if (!metadata.styles.includes(style)) {
			return false;
		}
		if (metadata.variable) {
			const entry = variablePreviewEntry(registry, style);
			const source = registry.sources.find(
				({ sha256 }) => sha256 === entry?.source,
			);
			if (!source) {
				return false;
			}
			const range = source.weight;
			return typeof range === 'number'
				? (source.declaredVariant?.weight ?? range) === weight
				: weight >= range.min && weight <= range.max;
		}
		const entry = registry.distribution.static?.find(
			(entry) => entry.style === style && entry.weight === weight,
		);
		return (
			metadata.weights.includes(weight) &&
			registry.sources.some((source) => source.sha256 === entry?.source)
		);
	});

export const selectRegistryPreviewSource = (
	registry: RegistryFamily,
	options: {
		variableAvailable: boolean;
		style: 'normal' | 'italic';
		weight: number;
	},
) => {
	const sourceByHash = new Map(
		registry.sources.map((source) => [source.sha256, source]),
	);
	if (options.variableAvailable) {
		const variableEntry = variablePreviewEntry(registry, options.style);
		if (variableEntry) {
			return sourceByHash.get(variableEntry.source);
		}
	}

	const staticEntries = registry.distribution.static?.filter(
		(entry) => entry.style === options.style,
	);
	const staticEntry = staticEntries?.length
		? staticEntries.reduce((closest, entry) =>
				Math.abs(entry.weight - options.weight) <
				Math.abs(closest.weight - options.weight)
					? entry
					: closest,
			)
		: undefined;
	if (staticEntry) {
		return sourceByHash.get(staticEntry.source);
	}

	return sourceByHash.get(registry.previewSource);
};

export const getFontFamilyStack = (
	metadata: FontPreviewIdentity,
	variableAvailable = metadata.variable,
	registry: Pick<RegistryFamily, 'previewContext'>,
) => {
	const family = getFontPreviewFamily(metadata, variableAvailable);
	const genericFamilies = new Set([
		'sans-serif',
		'serif',
		'monospace',
		'cursive',
		'fantasy',
		'system-ui',
		'ui-sans-serif',
		'ui-serif',
		'ui-monospace',
		'ui-rounded',
	]);
	const fallbacks = registry.previewContext?.fallbackFamilies ?? [
		'Fallback Outline',
	];
	const quotedFallbacks = fallbacks.map((fallback) =>
		genericFamilies.has(fallback) ? fallback : `"${fallback}"`,
	);
	return [`"${family}"`, ...quotedFallbacks].join(', ');
};

export function specimenSettings(
	axes: Record<string, number>,
	features: Record<string, boolean>,
) {
	return {
		fontVariationSettings: Object.entries(axes)
			.map(([tag, value]) => `"${tag}" ${value}`)
			.join(', '),
		fontFeatureSettings: Object.entries(features)
			.map(([tag, enabled]) => `"${tag}" ${Number(enabled)}`)
			.join(', '),
	};
}
