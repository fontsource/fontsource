import type {
	FontFileFormat,
	FontSource,
	FontStyle,
	VariableAxisKey,
} from '../types';
import { formatStyle } from './style';

/** Name a published asset by its requested variant, not its CSS descriptor. */
export const generateFontFilename = (
	familyId: string,
	subset: string,
	weightOrAxis: number | VariableAxisKey,
	variantStyle: FontStyle,
	sliceIndex: number,
	format: FontFileFormat,
	tech?: FontSource['tech'],
): string => {
	const variant =
		typeof weightOrAxis === 'number'
			? weightOrAxis
			: weightOrAxis.toLowerCase();
	const sliceSuffix = sliceIndex > 0 ? `-${sliceIndex}` : '';

	const colorSuffix = tech === 'color-SVG' ? '-svg' : '';
	return `${familyId}-${subset}-${variant}-${formatStyle(variantStyle)}${sliceSuffix}${colorSuffix}.${format}`;
};
