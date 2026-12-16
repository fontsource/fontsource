import { execFileSync } from 'node:child_process';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import { consola } from 'consola';

import { listFamilyKeys, registryData } from './data.ts';
import {
	familyOverridesSchema,
	languageCatalogSchema,
	replacementRegistrySchema,
	upstreamsSchema,
} from './families/schema.ts';
import { validateRegistry } from './families/validator.ts';
import { applyFamilyOverrides, applyReplacements } from './generate.ts';
import { assertGitPathClean, getGitRevision, openGitSnapshot } from './git.ts';
import { generateFontFiles } from './providers/font-files.ts';
import { readJson, writeJson } from './shared.ts';

const logger = consola.withTag('registry');

const { values, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		write: { type: 'boolean' },
		sparse: { type: 'boolean' },
	},
});
const [repository] = positionals;
if (
	!repository ||
	positionals.length !== 1 ||
	(values.sparse && !values.write)
) {
	throw new Error(
		'Usage: check-font-files.ts <font-files-repo> [--write [--sparse]]',
	);
}

assertGitPathClean(repository, 'sources');
const revision = getGitRevision(repository);
const data = registryData;
const upstreams = upstreamsSchema.parse(
	await readJson(join(data, 'upstreams.json')),
);

// Compare both ends of renames so the previous family can be deprecated.
const changed = new Set<string>();
if (values.write) {
	const range = `${upstreams.fontFiles.revision}..${revision}`;
	const paths = execFileSync(
		'git',
		['diff', '--name-only', '--no-renames', '-z', range, '--', 'sources/'],
		{ cwd: repository, encoding: 'utf8' },
	);
	for (const path of paths.split('\0')) {
		const directory = path.match(/^(sources\/[^/]+)\//)?.[1];
		if (directory) {
			changed.add(directory);
		}
	}

	if (!changed.size) {
		logger.success('No font-files source changes');
		process.exit(0);
	}

	// Fetch all selected blobs at once in a disposable partial clone.
	if (values.sparse) {
		execFileSync('git', ['sparse-checkout', 'set', ...changed], {
			cwd: repository,
			stdio: 'inherit',
		});
	}
}

// PR checks scan all families in a disposable copy.
const snapshot = openGitSnapshot(
	repository,
	revision,
	values.write ? [...changed] : ['sources'],
);
const temporary = values.write
	? undefined
	: await mkdtemp(join(tmpdir(), 'fontsource-registry-'));
const root = temporary ? join(temporary, 'data') : data;

try {
	if (temporary) {
		await cp(data, root, { recursive: true });
	}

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
		.filter((id) => !values.write || changed.has(`sources/${id}`));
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

	await applyFamilyOverrides(root, await listFamilyKeys(root), familyOverrides);
	await applyReplacements(
		root,
		familyIds.map((family) => `fontsource/${family}`),
		replacements,
	);

	await validateRegistry(root);
	if (values.write) {
		// Failed validation must leave the same changes available for retry.
		upstreams.fontFiles.revision = revision;
		await writeJson(join(root, 'upstreams.json'), upstreams);
	}
	logger.success(`Checked ${familyIds.length} Fontsource font families`);
} finally {
	if (temporary) {
		await rm(temporary, { recursive: true, force: true });
	}
}
