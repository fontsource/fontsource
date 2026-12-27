import type { FontSource } from '../types';

/** Validated face data. The renderer escapes CSS syntax; callers own metadata validation. */
export interface CSSFontFace {
	family: string;
	style: string;
	weight: number | string;
	isVariable?: boolean;
	stretch?: string | null;
	/** null deliberately omits the descriptor for an unrestricted face. */
	unicodeRange: string | null;
	sources: readonly {
		/** Trusted URL, already safe for unquoted CSS url(). */
		url: string;
		tech?: FontSource['tech'];
		format: 'woff' | 'woff2' | 'truetype' | 'opentype' | 'woff2-variations';
	}[];
}

export interface CSSRenderOptions {
	display?: string;
	minify?: boolean;
}

// Escape single-quoted CSS strings; metadata validation belongs to callers.
const quote = (value: string): string =>
	`'${value
		.replaceAll('\\', '\\\\')
		.replaceAll("'", "\\'")
		.replaceAll('\n', '\\a ')
		.replaceAll('\r', '\\d ')
		.replaceAll('\f', '\\c ')}'`;

/** Render one face in the same canonical form for packages, CDN responses and previews. */
export const renderFontFaceRule = (
	face: CSSFontFace,
	{ display = 'swap', minify = false }: CSSRenderOptions = {},
): string => {
	if (face.sources.length === 0) {
		throw new Error('renderFontFace requires at least one source');
	}

	const family =
		face.isVariable && !face.family.endsWith(' Variable')
			? `${face.family} Variable`
			: face.family;
	const space = minify ? '' : ' ';
	const declarations = [
		// Quoting preserves names containing punctuation, digits or CSS keywords.
		`font-family:${space}${quote(family)};`,
		`font-style:${space}${face.style};`,
		`font-display:${space}${display};`,
		`font-weight:${space}${face.weight};`,
	];
	if (face.stretch) {
		declarations.push(`font-stretch:${space}${face.stretch};`);
	}

	const sources = face.sources.map(({ url, format, tech }) => {
		// Legacy hints such as 'woff2-variations' require string syntax.
		const sourceFormat =
			format === 'woff2-variations' ? "'woff2-variations'" : format;
		const source = `url(${url}) format(${sourceFormat})`;
		return tech ? `${source} tech(${tech})` : source;
	});
	declarations.push(`src:${space}${sources.join(`,${space}`)};`);
	if (face.unicodeRange) {
		declarations.push(`unicode-range:${space}${face.unicodeRange};`);
	}

	return minify
		? `@font-face{${declarations.join('')}}`
		: `@font-face {\n  ${declarations.join('\n  ')}\n}`;
};
