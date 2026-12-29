export {
	createFontContext,
	type FontContext,
	withFontContext,
} from './context';
export {
	type ConversionResult,
	convertFont,
	planConversionFormats,
	UnsupportedCffToTtfError,
} from './conversion';
export { decodeDesktopFont } from './desktop-font';
export { buildFont, compileFaces, compileFont, UnicodeSet } from './processor';
export type {
	CSSAsset,
	FontAsset,
	FontBuildCharacters,
	FontBuildConfig,
	FontBuildResult,
	FontBuildTarget,
	FontCharacterSet,
	FontConfig,
	FontFace,
	FontFileFormat,
	FontSource,
	FontStyle,
	FontSubsetSlice,
	VariableAxisConfig,
	VariableAxisKey,
	VariableFontAxis,
	WebFontFormat,
} from './types';
export { getVariableAxisKeys } from './utils/variable';
