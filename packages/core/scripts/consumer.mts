import * as Core from '@fontsource-utils/core';
import * as CSS from '@fontsource-utils/core/css';
import * as Inspection from '@fontsource-utils/core/inspection';
import * as Variable from '@fontsource-utils/core/variable';

// Keep each published name usable as a type, not just a same-named value.
export type PublicTypes = [
	Core.ConversionResult,
	Core.CSSAsset,
	Core.FontAsset,
	Core.FontBuildCharacters,
	Core.FontBuildConfig,
	Core.FontBuildResult,
	Core.FontBuildTarget,
	Core.FontCharacterSet,
	Core.FontConfig,
	Core.FontContext,
	Core.FontFace,
	Core.FontFileFormat,
	Core.FontSource,
	Core.FontStyle,
	Core.FontSubsetSlice,
	Core.VariableAxisConfig,
	Core.VariableAxisKey,
	Core.VariableFontAxis,
	Core.WebFontFormat,
	CSS.CSSAsset,
	CSS.CSSFontFace,
	CSS.FontConfig,
	CSS.FontFace,
	CSS.FontStyle,
	CSS.UrlResolver,
	Inspection.FontInspection,
	Inspection.FontInspectionAxis,
	Variable.VariableAxisKey,
	Variable.VariableFontAxis,
];

// Consumers can pass inspection data through generic record APIs.
type InspectedFont = Awaited<ReturnType<typeof Inspection.inspectFont>>;
type RecordValue<T extends Record<string, unknown>> = T;
type AxisValue<T extends Record<string, string | number>> = T;
const weight: AxisValue<InspectedFont['axes'][number]> = {
	tag: 'wght',
	min: 100,
	max: 900,
	default: 400,
};
const config: Variable.VariableAxisConfig = { wght: weight };
const face: Pick<RecordValue<InspectedFont>, 'weight'> = { weight };
if (
	!Inspection.fontSupportsWeight(face, 400) ||
	CSS.formatAxisValue(weight) !== '100 900' ||
	Core.getVariableAxisKeys(config).join() !== 'wght' ||
	Variable.getVariableAxisKeys(config).join() !== 'wght'
) {
	throw new Error('Unexpected variable font exports');
}
