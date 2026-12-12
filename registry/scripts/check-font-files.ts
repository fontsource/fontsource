import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { consola } from 'consola';

import { generateFontFiles } from './font-files.ts';
import { applyFamilyOverrides, applyReplacements } from './generate.ts';
import { assertGitPathClean, getGitRevision, openGitSnapshot } from './git.ts';
import {
	familyOverridesSchema,
	languageCatalogSchema,
	replacementRegistrySchema,
	upstreamsSchema,
} from './schema.ts';
import { readJson, writeJson } from './shared.ts';
import { listFamilyKeys, validateRegistry } from './validator.ts';

const logger = consola.withTag('registry');

const [repository, mode, ...directories] = process.argv.slice(2);
const update = mode === '--write';
if (!repository || (mode && !update) || (update && !directories.length)) {
	throw new Error(
		'Usage: check-font-files.ts <font-files-repo> [--write sources/<id> ...]',
	);
}

assertGitPathClean(repository, 'sources');
const revision = getGitRevision(repository);

// The PR check scans every family in a disposable copy. A catalog update
// hydrates only the directories changed since the last recorded upstream.
const snapshot = openGitSnapshot(
	repository,
	revision,
	update ? directories : ['sources'],
);
const changed = new Set(directories);

const data = join(import.meta.dirname, '..', 'data');
const temporary = update
	? undefined
	: await mkdtemp(join(tmpdir(), 'fontsource-registry-'));
const root = temporary ? join(temporary, 'data') : data;

try {
	if (temporary) {
		await cp(data, root, { recursive: true });
	}

	const upstreams = upstreamsSchema.parse(
		await readJson(join(root, 'upstreams.json')),
	);
	const languages = languageCatalogSchema.parse(
		await readJson(join(root, 'languages.json')),
	);
	const replacements = replacementRegistrySchema.parse(
		await readJson(join(root, 'replacements.json')),
	);
	const familyOverrides = familyOverridesSchema.parse(
		await readJson(join(root, 'family-overrides.json')),
	);

	const familyKeys = await listFamilyKeys(root);
	const previousFamilyIds = familyKeys
		.filter((family) => family.startsWith('fontsource/'))
		.map((family) => family.slice('fontsource/'.length))
		// Include deletions, but never deprecate an unselected family.
		.filter((id) => !update || changed.has(`sources/${id}`));
	const googleFamilyIds = familyKeys
		.filter((family) => family.startsWith('google/'))
		.map((family) => family.slice('google/'.length));

	logger.start(`Checking fontsource/font-files@${revision}`);
	const familyIds = await generateFontFiles(
		snapshot,
		root,
		previousFamilyIds,
		languages,
		googleFamilyIds,
		(message) => {
			throw new Error(message);
		},
	);

	await writeJson(join(root, 'upstreams.json'), {
		...upstreams,
		fontFiles: {
			repository: 'fontsource/font-files',
			revision,
		},
	});
	await applyFamilyOverrides(root, await listFamilyKeys(root), familyOverrides);
	await applyReplacements(
		root,
		familyIds.map((family) => `fontsource/${family}`),
		replacements,
	);

	await validateRegistry(root);
	logger.success(`Checked ${familyIds.length} Fontsource font families`);
} finally {
	if (temporary) {
		await rm(temporary, { recursive: true, force: true });
	}
}
