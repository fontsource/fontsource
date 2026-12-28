import type { UnicodeSet } from '@ayuhito/unicode-set';

/** Compressed webfont formats emitted by package builds. */
export type WebFontFormat = 'woff' | 'woff2';

/** Any font file format that a public config or asset reference may expose. */
export type FontFileFormat = WebFontFormat | 'ttf';

type UnicodeRangeMap = Record<string, string>;

export interface FontSubsetSlice {
	/** Published numeric suffix for this slice. */
	id: number;
	/** CSS unicode-range covered by this slice. */
	unicodeRange: string;
}

export interface VariableFontAxis {
	default?: string | number;
	min: string | number;
	max: string | number;
	step?: string | number;
}

export interface VariableAxisConfig {
	wght?: VariableFontAxis;
	slnt?: VariableFontAxis;
	wdth?: VariableFontAxis;
	opsz?: VariableFontAxis;
	ital?: VariableFontAxis;
	[key: string]: VariableFontAxis | undefined;
}

type CustomVariableAxisKey = string & {};

/**
 * Published variable axis keys include the direct standard tags, aggregate
 * package keys, and any custom OpenType axis tag such as `MONO` or `CASL`.
 */
export type VariableAxisKey =
	| 'wght'
	| 'wdth'
	| 'slnt'
	| 'opsz'
	| 'standard'
	| 'full'
	| CustomVariableAxisKey;

export type FontStyle =
	| 'normal'
	| 'italic'
	| `oblique ${number}deg`
	| `oblique ${number}deg ${number}deg`;

export interface FontSource {
	/** CSS font technology required to use this source. */
	tech?: 'color-COLRv1' | 'color-SVG';
	format: FontFileFormat;
	filename: string;
}

interface FontFaceBase {
	subset: string;
	weight: number | string;
	style: FontStyle;
	unicodeRange: string;
	sliceIndex: number;
}

export interface FontFace extends FontFaceBase {
	isVariable: boolean;
	sources: FontSource[];
	axisKey?: VariableAxisKey;
	/** Distribution style for filenames and imports when it differs from the CSS descriptor. */
	variantStyle?: FontStyle;
	/** Axes retained in the emitted binary, not all axes in the original source. */
	axes?: Array<{ tag: string; min: number; max: number; default: number }>;
	stretch?: string | null;
}

interface FontIdentity {
	id?: string;
	family: string;
}

interface FontSelection {
	subsets: string[];
	weights: number[];
	styles: FontStyle[];
	unicodeRange?: UnicodeRangeMap;
	/** Optional precomputed slices for large Unicode subsets such as CJK fonts. */
	subsetSlices?: Record<string, FontSubsetSlice[]>;
}

interface FormatOptions<TFormat extends FontFileFormat> {
	formats?: TFormat[];
}

export interface FontConfig
	extends FontIdentity,
		FontSelection,
		FormatOptions<FontFileFormat> {
	variable?: VariableAxisConfig;
}

export interface FontCharacterSet {
	subset: string;
	/** Unicode coverage requested for this subset. */
	codepoints: UnicodeSet;
	/** Numbered slices start at 1; named subsets omit this field. */
	sliceIndex?: number;
}

export type FontBuildCharacters = 'all' | FontCharacterSet[];

export type FontBuildTarget =
	| {
			type: 'static';
			source: Uint8Array;
			weight: number;
			style: FontStyle;
			/** Export one color technology from a whole, static font. */
			tech?: FontSource['tech'];
	  }
	// Axes describe the available bundle; omitted axes are pinned during compilation.
	| {
			type: 'variable';
			source: Uint8Array;
			style: FontStyle;
			axisKey: VariableAxisKey;
			axes: VariableAxisConfig;
	  };

export interface FontBuildConfig extends FontIdentity {
	targets: FontBuildTarget[];
	characters: FontBuildCharacters;
	/** Positions for omitted axes. Target weight, style and retained ranges take precedence. */
	axisDefaults?: Record<string, number>;
	/** Include source codepoints outside the bundled subsets as an extra face. */
	includeRemainingCharacters?: boolean;
	/** Override the subsetter's web defaults; true retains a feature, false removes it. */
	featureSettings?: Record<string, boolean>;
	formats?: WebFontFormat[];
}

export interface FontAsset extends FontSource {
	content: Uint8Array;
}

export interface CSSAsset {
	filename: string;
	content: string;
}

export interface FontBuildResult {
	css: CSSAsset[];
	fonts: FontAsset[];
	faces: FontFace[];
	/** CSS filenames mapped to indexes in faces, in rendering order. */
	entrypoints: Record<string, number[]>;
}
