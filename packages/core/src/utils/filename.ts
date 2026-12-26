import type {
	FontFileFormat,
	FontSource,
	FontStyle,
	VariableAxisKey,
	WebFontFormat,
} from '../types';
import { formatStyle } from './style';

export const generateStaticFilename = (
	familyId: string,
	subset: string,
	weight: number,
	style: FontStyle,
	sliceIndex: number,
	format: FontFileFormat,
	tech?: FontSource['tech'],
): string => {
	const filenameStyle = formatStyle(style);
	const sliceSuffix = sliceIndex > 0 ? `-${sliceIndex}` : '';

	const colorSuffix = tech === 'color-SVG' ? '-svg' : '';
	return `${familyId}-${subset}-${weight}-${filenameStyle}${sliceSuffix}${colorSuffix}.${format}`;
};

export const generateVariableFilename = (
	familyId: string,
	subset: string,
	axisKey: VariableAxisKey,
	style: FontStyle,
	sliceIndex: number,
	format: WebFontFormat,
): string => {
	const filenameStyle = formatStyle(style);
	const sliceSuffix = sliceIndex > 0 ? `-${sliceIndex}` : '';

	return `${familyId}-${subset}-${axisKey.toLowerCase()}-${filenameStyle}${sliceSuffix}.${format}`;
};
