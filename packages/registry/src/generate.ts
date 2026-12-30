import { join } from 'node:path';

import {
	automaticScripts,
	indivisibleSubset,
	languageScript,
} from '@fontsource-utils/distribution';
import {
	type DeprecationRegistry,
	deprecationRegistrySchema,
	type FamilyOverrides,
	familyDistributionSchema,
	familyOverridesSchema,
	familySchema,
	familyTagsSchema,
	taxonomySchema,
	upstreamsSchema,
} from '@fontsource-utils/formats/family';
import { openGitSnapshot } from '@fontsource-utils/git';
import { selectPreviewSubset } from '@fontsource-utils/providers/distribution';
import { readGoogleIcons } from '@fontsource-utils/providers/google-icons';
import { planOwnership } from '@fontsource-utils/providers/lifecycle';
import { logger } from '@fontsource-utils/telemetry/logger';

import {
	listFamilyKeys,
	listSubsetIds,
	readOwnership,
	registryData,
	retiredIds,
} from './data.ts';
import { applyOwnership } from './families/reconcile.ts';
import { syncFamilies } from './families/sync.ts';
import { reviewedDonation, validateRegistry } from './families/validator.ts';
import { generateFontFiles } from './providers/font-files.ts';
import { generateGoogle } from './providers/google.ts';
import { readEmojiDefinitions } from './providers/google-emoji.ts';
import { generateNam } from './providers/nam.ts';
import { type Grants, readGrants, rfnReference } from './rfn.ts';
import { readJson, readJsonIfExists, writeJson } from './shared.ts';

export const applyFamilyOverrides = async (
	root: string,
	families: readonly string[],
	overrides: FamilyOverrides,
	grants: Grants,
): Promise<void> => {
	const familyById = new Map(
		families.map((key) => [key.slice(key.indexOf('/') + 1), key]),
	);
	for (const id of Object.keys(overrides)) {
		if (!familyById.has(id)) {
			throw new Error(`Family override ${id} does not exist`);
		}
	}
	await Promise.all(
		Array.from(familyById, async ([id, familyKey]) => {
			const path = join(root, 'families', familyKey, 'family.json');
			const family = familySchema.parse(await readJson(path));
			const entries = grants.get(familyKey);
			const rfn =
				entries &&
				(await rfnReference(
					join(root, 'families', familyKey),
					entries,
					family,
				));
			const prior = family.provenance.rfn;
			if (entries && !rfn) {
				logger.warn('Reserved font name needs review', {
					operation: 'registry.generate',
					fontId: id,
				});
			}
			const override = overrides[id];
			const { homepage, donation, ...fields } = override ?? {};
			const link = reviewedDonation(id, family, donation);
			if (
				!override &&
				link === family.project?.donation &&
				prior?.agreement === rfn?.agreement
			) {
				return;
			}
			const updated = {
				...family,
				...fields,
				provenance: { ...family.provenance, rfn },
			};
			if (homepage && !family.project) {
				throw new Error(`${id} needs a project for its homepage`);
			}
			if (family.project) {
				updated.project = {
					...family.project,
					homepage: homepage ?? family.project.homepage,
					donation: link,
				};
			}
			if (override?.previewSubset) {
				const distribution = familyDistributionSchema.parse(
					await readJson(
						join(root, 'families', familyKey, 'distribution.json'),
					),
				);
				updated.previewSubset = selectPreviewSubset(
					distribution,
					override.previewSubset,
				);
			}
			if (
				updated.primaryLanguage &&
				!updated.languages.includes(updated.primaryLanguage)
			) {
				delete updated.primaryLanguage;
			}
			await writeJson(path, updated);
		}),
	);
};

export const applyDeprecations = async (
	root: string,
	families: readonly string[],
	deprecations: DeprecationRegistry,
): Promise<void> => {
	await Promise.all(
		families.map(async (familyKey) => {
			const id = familyKey.slice(familyKey.indexOf('/') + 1);
			if (!Object.hasOwn(deprecations, id)) {
				return;
			}
			const path = join(root, 'families', familyKey, 'family.json');
			const family = familySchema.parse(await readJson(path));
			await writeJson(path, { ...family, status: 'deprecated' });
		}),
	);
};

interface Checkout {
	repository: string;
	revision: string;
}

interface RegistryInputs {
	google: Checkout;
	googleIcons: Checkout;
	nam: Checkout;
	fontFiles: Checkout;
	root?: string;
	report?: (warning: string) => Promise<void>;
}

export const generateRegistry = async (
	inputs: RegistryInputs,
): Promise<void> => {
	const { root = registryData } = inputs;
	const google = openGitSnapshot(
		inputs.google.repository,
		inputs.google.revision,
	);
	const googleIcons = openGitSnapshot(
		inputs.googleIcons.repository,
		inputs.googleIcons.revision,
		['LICENSE', 'font', 'variablefont'],
	);
	const nam = openGitSnapshot(inputs.nam.repository, inputs.nam.revision);
	const fontFiles = openGitSnapshot(
		inputs.fontFiles.repository,
		inputs.fontFiles.revision,
		['sources'],
	);
	const grants = readGrants(inputs.fontFiles.repository, fontFiles.revision);
	const previous = await readOwnership(root);
	const deprecationsValue = await readJsonIfExists(
		join(root, 'deprecations.json'),
	);
	const deprecations = deprecationRegistrySchema.parse(deprecationsValue ?? {});
	const retired = retiredIds(deprecations);
	const familyTags = familyTagsSchema.parse(
		(await readJsonIfExists(join(root, 'family-tags.json'))) ?? {},
	);
	const familyOverrides = familyOverridesSchema.parse(
		(await readJsonIfExists(join(root, 'family-overrides.json'))) ?? {},
	);
	const taxonomy = taxonomySchema.parse(
		await readJson(join(registryData, 'taxonomy.json')),
	);
	await writeJson(join(root, 'taxonomy.json'), taxonomy);

	const previousSubsets = new Set(await listSubsetIds(root));
	const subsets = await generateNam(
		nam,
		root,
		await readEmojiDefinitions(join(root, 'google-web')),
	);

	logger.info('Generating Google font families', {
		operation: 'registry.generate',
		provider: 'google',
		revision: google.revision,
	});
	const {
		ids: googleFamilies,
		heldMigrations,
		matchLanguages,
	} = await generateGoogle(
		google,
		root,
		previous.fontsource,
		taxonomy,
		new Set(subsets),
		retired,
		inputs.report,
	);
	const plan = planOwnership(
		previous,
		{
			type: 'full',
			google: googleFamilies,
			heldMigrations,
		},
		retired,
	);
	await applyOwnership(root, plan);
	logger.info('Generating Google icon families', {
		operation: 'registry.generate',
		provider: 'google-icons',
		revision: googleIcons.revision,
	});
	await syncFamilies(
		root,
		'google-icons',
		previous['google-icons'],
		readGoogleIcons(googleIcons).filter(({ id }) => !retired.has(id)),
	);
	logger.info('Generating Fontsource font families', {
		operation: 'registry.generate',
		provider: 'fontsource',
		revision: fontFiles.revision,
	});
	await generateFontFiles(
		fontFiles,
		root,
		plan.community,
		matchLanguages,
		plan.reserved,
	);

	const families = await listFamilyKeys(root);

	await writeJson(
		join(root, 'upstreams.json'),
		upstreamsSchema.parse({
			googleFonts: {
				repository: 'google/fonts',
				revision: google.revision,
				...(heldMigrations.length && { heldMigrations }),
			},
			googleIcons: {
				repository: 'google/material-design-icons',
				revision: googleIcons.revision,
			},
			namFiles: {
				repository: 'googlefonts/nam-files',
				revision: nam.revision,
			},
			fontFiles: {
				repository: 'fontsource/font-files',
				revision: fontFiles.revision,
			},
		}),
	);
	await writeJson(join(root, 'deprecations.json'), deprecations);
	await writeJson(join(root, 'family-tags.json'), familyTags);
	await writeJson(join(root, 'family-overrides.json'), familyOverrides);
	await applyFamilyOverrides(root, families, familyOverrides, grants);
	await applyDeprecations(root, families, deprecations);
	const registry = await validateRegistry(root);
	// A new definition doesn't automatically justify a new public import.
	const added = subsets.filter((id) => !previousSubsets.has(id));
	const unmapped = new Set<string>();
	for (const { id, provider, family, characters } of registry.families) {
		if (
			characters !== 'all' ||
			indivisibleSubset({
				id,
				provider,
				classifications: family.classifications,
			})
		) {
			continue;
		}
		for (const language of family.languages) {
			const script = languageScript(language);
			if (script && !Object.hasOwn(automaticScripts, script)) {
				unmapped.add(script);
			}
		}
	}
	const review = [
		added.length && `New subset definitions: ${added.join(', ')}`,
		unmapped.size &&
			`Scripts without automatic selection: ${[...unmapped].sort().join(', ')}`,
	]
		.filter(Boolean)
		.join('\n\n');
	if (review) {
		await inputs.report?.(`${review}\n\n`);
	}
	logger.info('Validated registry', {
		operation: 'registry.validate',
		families: families.length,
		subsets: subsets.length,
		coverageReview: inputs.report ? undefined : review || undefined,
	});
};
