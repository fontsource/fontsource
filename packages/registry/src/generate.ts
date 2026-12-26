import { rm } from 'node:fs/promises';
import { join } from 'node:path';

import { consola } from 'consola';

import { listFamilyKeys, registryData } from './data.ts';
import { selectPreviewSubset } from './families/distribution.ts';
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
} from './families/schema.ts';
import { validateRegistry } from './families/validator.ts';
import { openGitSnapshot } from './git.ts';
import { generateFontFiles } from './providers/font-files.ts';
import { generateGoogle } from './providers/google/sync.ts';
import { readEmojiDefinitions } from './providers/google-emoji.ts';
import { generateGoogleIcons } from './providers/google-icons.ts';
import { generateNam } from './providers/nam.ts';
import {
	compareStrings,
	readJson,
	readJsonIfExists,
	writeJson,
} from './shared.ts';

const logger = consola.withTag('registry');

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
			const updated = { ...family, ...override };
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
	const previousFamilies = await listFamilyKeys(root);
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
	const previousGoogleIds = previousFamilies
		.filter((family) => family.startsWith('google/'))
		.map((family) => family.slice('google/'.length));
	const previousGoogleIconIds = previousFamilies
		.filter((family) => family.startsWith('google-icons/'))
		.map((family) => family.slice('google-icons/'.length));
	const previousFontsourceIds = previousFamilies
		.filter((family) => family.startsWith('fontsource/'))
		.map((family) => family.slice('fontsource/'.length));
	const taxonomy = taxonomySchema.parse(
		await readJson(join(registryData, 'taxonomy.json')),
	);
	await writeJson(join(root, 'taxonomy.json'), taxonomy);

	logger.start(`Generating subsets from googlefonts/nam-files@${nam.revision}`);
	const subsets = await generateNam(
		nam,
		root,
		await readEmojiDefinitions(join(root, 'google-web')),
	);
	logger.success(`Generated ${subsets.length} subsets`);

	logger.start(`Generating families from google/fonts@${google.revision}`);
	const {
		ids: googleFamilies,
		heldMigrations,
		matchLanguages,
	} = await generateGoogle(
		google,
		root,
		previousGoogleIds,
		taxonomy,
		new Set(subsets),
		inputs.report,
	);
	logger.success(`Generated ${googleFamilies.length} Google font families`);
	for (const id of previousFontsourceIds) {
		if (!googleFamilies.includes(id)) {
			continue;
		}
		await rm(join(root, 'families', 'fontsource', id), { recursive: true });
		logger.info(`Migrated ${id} from Fontsource to Google`);
	}
	logger.start(
		`Generating families from google/material-design-icons@${googleIcons.revision}`,
	);
	const googleIconFamilies = await generateGoogleIcons(
		googleIcons,
		root,
		previousGoogleIconIds,
	);
	logger.success(`Generated ${googleIconFamilies.length} Google icon families`);
	logger.start(
		`Generating families from fontsource/font-files@${fontFiles.revision}`,
	);
	const fontsourceFamilies = await generateFontFiles(
		fontFiles,
		root,
		previousFontsourceIds,
		matchLanguages,
		// An unsuccessful takeover must not refresh or deprecate the old record.
		[...googleFamilies, ...heldMigrations],
	);
	logger.success(
		`Generated ${fontsourceFamilies.length} Fontsource font families`,
	);

	const families = [
		...googleFamilies.map((family) => `google/${family}`),
		...googleIconFamilies.map((family) => `google-icons/${family}`),
		...[...fontsourceFamilies, ...heldMigrations].map(
			(family) => `fontsource/${family}`,
		),
	].toSorted(compareStrings);

	await writeJson(
		join(root, 'upstreams.json'),
		upstreamsSchema.parse({
			googleFonts: {
				repository: 'google/fonts',
				revision: google.revision,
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
	logger.start('Validating registry');
	await validateRegistry(root);
	logger.success('Registry is valid');
};
