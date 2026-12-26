import type { FontFileFormat, FontStyle, VariableAxisKey } from '../types';
import { formatStyle } from './style';

/** Name a published asset by its requested variant, not its CSS descriptor. */
export const generateFontFilename = (
	familyId: string,
	subset: string,
	weightOrAxis: number | VariableAxisKey,
	variantStyle: FontStyle,
	sliceIndex: number,
	format: FontFileFormat,
): string => {
	const variant =
		typeof weightOrAxis === 'number'
			? weightOrAxis
			: weightOrAxis.toLowerCase();
	const sliceSuffix = sliceIndex > 0 ? `-${sliceIndex}` : '';

	return `${familyId}-${subset}-${variant}-${formatStyle(variantStyle)}${sliceSuffix}.${format}`;
};
