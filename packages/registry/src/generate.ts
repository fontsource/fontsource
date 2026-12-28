import { join } from 'node:path';

import {
	type FamilyOverrides,
	familyDistributionSchema,
	familyOverridesSchema,
	familySchema,
	familyTagsSchema,
	type ReplacementRegistry,
	replacementRegistrySchema,
	taxonomySchema,
	upstreamsSchema,
} from '@fontsource-utils/formats/family';
import { openGitSnapshot } from '@fontsource-utils/git';
import { selectPreviewSubset } from '@fontsource-utils/providers/distribution';
import { readGoogleIcons } from '@fontsource-utils/providers/google-icons';
import { planOwnership } from '@fontsource-utils/providers/lifecycle';
import { logger } from '@fontsource-utils/telemetry/logger';

import { listFamilyKeys, readOwnership, registryData } from './data.ts';
import { applyOwnership } from './families/reconcile.ts';
import { syncFamilies } from './families/sync.ts';
import { validateRegistry } from './families/validator.ts';
import { generateFontFiles } from './providers/font-files.ts';
import { generateGoogle } from './providers/google.ts';
import { readEmojiDefinitions } from './providers/google-emoji.ts';
import { generateNam } from './providers/nam.ts';
import { readJson, readJsonIfExists, writeJson } from './shared.ts';

export const applyFamilyOverrides = async (
	root: string,
	families: readonly string[],
	overrides: FamilyOverrides,
): Promise<void> => {
	const familyById = new Map(
		families.map((key) => [key.slice(key.indexOf('/') + 1), key]),
	);
	await Promise.all(
		Object.entries(overrides).map(async ([id, override]) => {
			const familyKey = familyById.get(id);
			if (!familyKey) {
				throw new Error(`Family override ${id} does not exist`);
			}
			const path = join(root, 'families', familyKey, 'family.json');
			const family = familySchema.parse(await readJson(path));
			const { homepage, ...fields } = override;
			const updated = { ...family, ...fields };
			if (homepage) {
				if (!family.project) {
					throw new Error(`${id} needs a project for its homepage`);
				}
				updated.project = { ...family.project, homepage };
			}
			if (override.previewSubset) {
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

export const applyReplacements = async (
	root: string,
	families: readonly string[],
	replacements: ReplacementRegistry,
): Promise<void> => {
	await Promise.all(
		families.map(async (familyKey) => {
			const id = familyKey.slice(familyKey.indexOf('/') + 1);
			if (!Object.hasOwn(replacements, id)) {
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
	const previous = await readOwnership(root);
	const replacementsValue = await readJsonIfExists(
		join(root, 'replacements.json'),
	);
	const replacements = replacementRegistrySchema.parse(replacementsValue ?? {});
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
		inputs.report,
	);
	const plan = planOwnership(previous, {
		type: 'full',
		google: googleFamilies,
		heldMigrations,
	});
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
		readGoogleIcons(googleIcons),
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
	await writeJson(join(root, 'replacements.json'), replacements);
	await writeJson(join(root, 'family-tags.json'), familyTags);
	await writeJson(join(root, 'family-overrides.json'), familyOverrides);
	await applyFamilyOverrides(root, families, familyOverrides);
	await applyReplacements(root, families, replacements);
	await validateRegistry(root);
	logger.info('Validated registry', {
		operation: 'registry.validate',
		families: families.length,
		subsets: subsets.length,
	});
};
