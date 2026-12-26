import { execFileSync } from 'node:child_process';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
	familyOverridesSchema,
	languageCatalogSchema,
	replacementRegistrySchema,
	upstreamsSchema,
} from '@fontsource-utils/formats/family';
import { createLanguageMatcher } from '@fontsource-utils/providers/languages';
import { logger } from '@fontsource-utils/telemetry/logger';

import { listFamilyKeys, registryData } from './data.ts';
import { validateRegistry } from './families/validator.ts';
import { applyFamilyOverrides, applyReplacements } from './generate.ts';
import { assertGitPathClean, getGitRevision, openGitSnapshot } from './git.ts';
import { generateFontFiles } from './providers/font-files.ts';
import { readJson, writeJson } from './shared.ts';

export async function checkFontFiles(
	repository: string,
	{ write, sparse }: { write?: boolean; sparse?: boolean } = {},
	data = registryData,
) {
	assertGitPathClean(repository, 'sources');
	const revision = getGitRevision(repository);
	const upstreams = upstreamsSchema.parse(
		await readJson(join(data, 'upstreams.json')),
	);

	// Compare both ends of renames so the previous family can be deprecated.
	const changed = new Set<string>();
	if (write) {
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
			logger.info('No font-files source changes', {
				operation: 'registry.check',
			});
			return;
		}

		// Fetch all selected blobs at once in a disposable partial clone.
		if (sparse) {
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
		write ? [...changed] : ['sources'],
	);
	const temporary = write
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
			.filter((id) => !write || changed.has(`sources/${id}`));
		const googleFamilyIds = familyKeys
			.filter((family) => family.startsWith('google/'))
			.map((family) => family.slice('google/'.length));

		logger.info('Checking fontsource/font-files', {
			operation: 'registry.check',
			revision,
		});
		const familyIds = await generateFontFiles(
			snapshot,
			root,
			previousFamilyIds,
			createLanguageMatcher(languages),
			googleFamilyIds,
			(message) => {
				throw new Error(message);
			},
		);

		await applyFamilyOverrides(
			root,
			await listFamilyKeys(root),
			familyOverrides,
		);
		await applyReplacements(
			root,
			familyIds.map((family) => `fontsource/${family}`),
			replacements,
		);

		await validateRegistry(root);
		if (write) {
			// Failed validation must leave the same changes available for retry.
			upstreams.fontFiles.revision = revision;
			await writeJson(join(root, 'upstreams.json'), upstreams);
		}
		logger.info('Checked Fontsource font families', {
			operation: 'registry.check',
			families: familyIds.length,
		});
	} finally {
		if (temporary) {
			await rm(temporary, { recursive: true, force: true });
		}
	}
}
