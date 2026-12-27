import type { GetFontResponse } from '@fontsource-utils/api';
import {
	type CSSFontFace,
	renderFontFaceRule,
} from '@fontsource-utils/core/css';

import type { FontManifest, FontPageMetadata } from './font-package';
import type { RegistryFamily, RegistrySource } from './registry';

type FontPreviewIdentity = Pick<GetFontResponse, 'family' | 'id' | 'variable'>;

interface PreviewLanguage {
	language: string;
	script: string;
}

export const registrySourcePreviewFamily = 'Fontsource Registry Preview';

export const getRegistrySourcePreviewFamily = (source: RegistrySource) =>
	`${registrySourcePreviewFamily} ${source.sha256.slice(0, 12)}`;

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

type PreviewSource = RegistrySource & {
	previewSources?: CSSFontFace['sources'];
};

// A whole-font color face can replace the generic preview without losing coverage.
export function withColorPreview(
	registry: RegistryFamily,
	faces: Pick<FontManifest['faces'][number], 'sources'>[],
	stylesheet: string,
) {
	const [face] = faces;
	const targets = registry.distribution.static;
	if (
		targets?.length !== 1 ||
		registry.distribution.characters.type !== 'all' ||
		faces.length !== 1 ||
		!face?.sources.some((source) => source.tech)
	) {
		return registry;
	}
	const previewSources = face.sources.map(({ filename, tech }) => ({
		url: new URL(`files/${filename}`, stylesheet).href,
		format: 'woff2' as const,
		tech,
	}));
	return {
		...registry,
		// Don't preload the unqualified WOFF2 before the browser chooses a source.
		sources: registry.sources.map(
			(source): PreviewSource =>
				source.sha256 === targets[0]?.source
					? { ...source, previewUrl: undefined, previewSources }
					: source,
		),
	};
}

export const getRegistrySourcePreviewCSS = (
	source: PreviewSource,
	fontFamily = registrySourcePreviewFamily,
) => {
	const files: CSSFontFace['sources'][number][] = [
		{
			url: source.downloadUrl,
			format: source.format === 'ttf' ? 'truetype' : 'opentype',
		},
	];
	// API, snapshot, and website releases can overlap during the backfill.
	if (source.previewUrl) {
		files.unshift({ url: source.previewUrl, format: 'woff2' });
	}
	const weight =
		typeof source.weight === 'number'
			? (source.declaredVariant?.weight ?? source.weight)
			: `${source.weight.min} ${source.weight.max}`;
	try {
		return renderFontFaceRule({
			family: fontFamily,
			style: source.declaredVariant?.style ?? source.style,
			weight,
			unicodeRange: null,
			sources:
				source.previewSources ??
				files.map(({ url, format }) => ({
					url: new URL(url, 'https://api.fontsource.org').toString(),
					format,
				})),
		});
	} catch {
		return '';
	}
};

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
		const variableEntries = registry.distribution.variable?.filter(
			(entry) => entry.style === options.style,
		);
		const variableEntry =
			variableEntries?.find((entry) => entry.axisKey === 'standard') ??
			variableEntries?.[0];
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
