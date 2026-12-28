import {
	fontSupportsStyle,
	fontSupportsWeight,
} from '@fontsource-utils/core/inspection';
import { getVariableAxisKeys } from '@fontsource-utils/core/variable';
import type {
	Family,
	FamilyDistribution,
	FamilySource,
} from '@fontsource-utils/formats/family';

export const publishedAxisKeys = (font: FamilySource['inspection']) =>
	getVariableAxisKeys(
		Object.fromEntries(font.axes.map((axis) => [axis.tag, axis])),
	);

export class DistributionSourceError extends Error {}

const requireOneSource = (count: number, message: string): void => {
	if (count === 0) {
		throw new DistributionSourceError(`${message} (none found)`);
	}
	if (count !== 1) {
		throw new DistributionSourceError(`${message} (found ${count})`);
	}
};

export const resolveDistributionSources = (
	distribution: FamilyDistribution,
	family: Pick<Family, 'sources'>,
	context: string,
): {
	defaultOpticalSize?: number;
	omitExtra?: FamilyDistribution['omitExtra'];
	static?: Array<
		NonNullable<FamilyDistribution['static']>[number] & { source: string }
	>;
	variable?: Array<
		NonNullable<FamilyDistribution['variable']>[number] & { source: string }
	>;
} => {
	// Every published entry must select one source without inventing a
	// weight/style cross-product or relying on source ordering.
	const fonts = family.sources.map((source) => ({
		font: source.inspection,
		source,
	}));
	const staticVariants = distribution.static?.map((variant) => {
		const staticMatches = fonts.filter(({ font, source }) => {
			if (font.axes.length > 0) {
				return false;
			}
			return source.variant
				? source.variant.weight === variant.weight &&
						source.variant.style === variant.style
				: fontSupportsWeight(font, variant.weight) &&
						fontSupportsStyle(font, variant.style);
		});
		if (staticMatches.length === 1) {
			return { ...variant, source: staticMatches[0].source.sha256 };
		}

		const variableMatches = fonts.filter(({ font, source }) => {
			if (font.axes.length === 0) {
				return false;
			}
			return (
				fontSupportsWeight(font, variant.weight) &&
				(fontSupportsStyle(font, variant.style) ||
					source.variant?.style === variant.style)
			);
		});
		if (staticMatches.length > 1 && variableMatches.length !== 1) {
			throw new DistributionSourceError(
				`${context} static ${variant.weight} ${variant.style} is ambiguous`,
			);
		}
		requireOneSource(
			variableMatches.length,
			`${context} static ${variant.weight} ${variant.style} must resolve to one source`,
		);
		return { ...variant, source: variableMatches[0].source.sha256 };
	});

	const variableVariants = distribution.variable?.map((variant) => {
		const matches = fonts.filter(({ font, source }) => {
			if (
				font.axes.length === 0 ||
				(!fontSupportsStyle(font, variant.style) &&
					source.variant?.style !== variant.style)
			) {
				return false;
			}
			return publishedAxisKeys(font).includes(variant.axisKey);
		});
		requireOneSource(
			matches.length,
			`${context} variable ${variant.axisKey} ${variant.style} must resolve to one source`,
		);
		return { ...variant, source: matches[0].source.sha256 };
	});

	return {
		static: staticVariants,
		variable: variableVariants,
		defaultOpticalSize: distribution.defaultOpticalSize,
		...(distribution.omitExtra && { omitExtra: distribution.omitExtra }),
	};
};

// A preview preference may outlive an upstream subset. Never advertise a
// missing import; use the normal fallback until the subset returns.
export const selectPreviewSubset = (
	{ characters }: Pick<FamilyDistribution, 'characters'>,
	preferred: string,
) =>
	characters !== 'all' && characters.subsets.some(({ id }) => id === preferred)
		? preferred
		: undefined;
