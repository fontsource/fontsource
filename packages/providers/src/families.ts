import type { FontContext } from '@fontsource-utils/core';
import type {
	Family,
	FamilyDistribution,
	familyIconsSchema,
} from '@fontsource-utils/formats/family';

export {
	isGoogleSource,
	planCommunityUpdates,
	planOwnership,
} from './lifecycle.ts';

// Inspect only selected families, one at a time, to bound WASM memory.
export interface FamilyInput {
	id: string;
	inspect: (ctx: FontContext) => Promise<FamilyCandidate>;
}

type Characters = FamilyDistribution['characters'];

// Candidates contain no registry paths. Only Google may need an already
// reviewed license when an upstream snapshot lacks the license text.
export interface FamilyCandidate {
	id: string;
	family: Family;
	license: string | undefined;
	axisDefaults?: FamilyDistribution['axisDefaults'];
	icons?: ReturnType<typeof familyIconsSchema.parse>;
	description?: string;
	article?: string;
	selectCharacters?: (previous: Characters) => Characters;
}

export const normalizeText = (value: string): string =>
	`${value.replaceAll('\r\n', '\n').trimEnd()}\n`;
