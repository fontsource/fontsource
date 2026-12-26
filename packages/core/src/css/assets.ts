import type {
	CSSAsset,
	FontFace,
	FontSource,
	VariableAxisConfig,
} from '../types';
import { type CSSRenderOptions, renderFontFaceRule } from './face-rule';
import { planCSSEntrypoints } from './planner';

export interface CSSOptions extends CSSRenderOptions {
	resolver?: UrlResolver;
}

export type UrlResolver = (input: {
	face: FontFace;
	source: FontSource;
}) => string;

/** Adapt build faces without inferring additional variants or filenames. */
const renderFontFace = (
	face: FontFace,
	family: string,
	options: CSSOptions,
): string =>
	renderFontFaceRule(
		{
			family,
			style: face.style,
			weight: face.weight,
			isVariable: face.isVariable,
			stretch: face.stretch,
			unicodeRange: face.unicodeRange === '' ? null : face.unicodeRange,
			sources: face.sources.map((source) => ({
				tech: source.tech,
				url: options.resolver
					? options.resolver({ face, source })
					: `./files/${source.filename}`,
				format:
					source.format === 'ttf'
						? 'truetype'
						: source.format === 'woff2' && face.isVariable
							? 'woff2-variations'
							: source.format,
			})),
		},
		options,
	);

/** Render the supplied faces in order, preserving their filenames and coverage. */
const generateCSS = (
	family: string,
	faces: readonly FontFace[],
	options: CSSOptions = {},
): string =>
	faces
		.map((face) => renderFontFace(face, family, options))
		.join(options.minify ? '' : '\n\n');

// Package builds render exactly the ordered face indices persisted in their manifest.
export const renderCSSAssets = (
	family: string,
	faces: readonly FontFace[],
	entrypoints: Record<string, number[]>,
	options: CSSOptions = {},
): CSSAsset[] => {
	const rendered = new Map<FontFace, string>();
	return Object.entries(entrypoints).map(([filename, indices]) => ({
		filename,
		content: indices
			.map((index) => {
				const face = faces[index];
				if (!face) {
					throw new Error(`Unknown face ${index} in ${filename}`);
				}
				const css = rendered.get(face) ?? renderFontFace(face, family, options);
				rendered.set(face, css);
				return css;
			})
			.join(options.minify ? '' : '\n\n'),
	}));
};

const generateCSSAssets = (
	family: string,
	faces: readonly FontFace[],
	options: CSSOptions & { variable?: VariableAxisConfig } = {},
): CSSAsset[] =>
	renderCSSAssets(
		family,
		faces,
		planCSSEntrypoints(faces, options.variable),
		options,
	);

export { generateCSS, generateCSSAssets };
