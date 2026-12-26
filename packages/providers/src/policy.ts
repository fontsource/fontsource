import type { FamilyDistribution } from '@fontsource-utils/formats/family';
import type { RegistryFamilyDetail } from '@fontsource-utils/formats/views';

// Google named subsets implicitly include the remaining glyphs. Older
// snapshots rely on this default; curated selections are limited by default.
function includesExtra(provider: string, selection: { includeExtra?: true }) {
	return selection.includeExtra === true || provider === 'google';
}

export function isIconFamily({
	provider,
	symbols,
}: Pick<RegistryFamilyDetail, 'provider' | 'symbols'>) {
	return (
		provider === 'google-icons' ||
		symbols?.inputModes.includes('name-ligature') === true
	);
}

export function includeRemainingCharacters(
	{
		provider,
		distribution,
	}: Pick<RegistryFamilyDetail, 'provider' | 'distribution'>,
	kind: 'static' | 'variable',
) {
	const { characters, omitExtra } = distribution;
	return (
		!omitExtra?.includes(kind) &&
		(characters.type === 'all' || includesExtra(provider, characters))
	);
}

// Preserve Google's implicit coverage when moving a family to Fontsource.
export function preserveGoogleCoverage(
	distribution: FamilyDistribution,
): FamilyDistribution {
	const { characters } = distribution;
	if (characters === 'all' || characters.includeExtra) {
		return distribution;
	}
	return { ...distribution, characters: { ...characters, includeExtra: true } };
}
