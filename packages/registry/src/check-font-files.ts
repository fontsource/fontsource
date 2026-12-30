import { execFileSync } from 'node:child_process';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
	familyOverridesSchema,
	languageCatalogSchema,
	upstreamsSchema,
} from '@fontsource-utils/formats/family';
import {
	assertGitPathClean,
	changedPaths,
	getGitRevision,
	openGitSnapshot,
} from '@fontsource-utils/git';
import { createLanguageMatcher } from '@fontsource-utils/providers/languages';
import { planOwnership } from '@fontsource-utils/providers/lifecycle';
import { logger } from '@fontsource-utils/telemetry/logger';

import {
	listFamilyKeys,
	readDeprecations,
	readOwnership,
	registryData,
	retiredIds,
} from './data.ts';
import { validateRegistry } from './families/validator.ts';
import { applyDeprecations, applyFamilyOverrides } from './generate.ts';
import { generateFontFiles } from './providers/font-files.ts';
import { readGrants } from './rfn.ts';
import { readJson, writeJson } from './shared.ts';

export async function checkFontFiles(
	repository: string,
	{ write, sparse }: { write?: boolean; sparse?: boolean } = {},
	data = registryData,
) {
	assertGitPathClean(repository, 'sources');
	assertGitPathClean(repository, 'rfn');
	const revision = getGitRevision(repository);
	const upstreams = upstreamsSchema.parse(
		await readJson(join(data, 'upstreams.json')),
	);

	// Compare both ends of renames so the previous family can be deprecated.
	const changed = new Set<string>();
	if (write) {
		const paths = changedPaths(
			repository,
			upstreams.fontFiles.revision,
			revision,
			['sources/', 'rfn/'],
		);
		for (const path of paths) {
			const directory = path.match(/^(sources\/[^/]+)\//)?.[1];
			if (directory) {
				changed.add(directory);
			}
		}

		if (!paths.length) {
			logger.info('No font-files source changes', {
				operation: 'registry.check',
			});
			return;
		}

		// Fetch all selected blobs at once in a disposable partial clone.
		if (sparse) {
			execFileSync('git', ['sparse-checkout', 'set', 'rfn', ...changed], {
				cwd: repository,
				stdio: 'inherit',
			});
		}
	}

	const grants = readGrants(repository, revision);
	// PR checks scan all families in a disposable copy.
	const snapshot = openGitSnapshot(
		repository,
		revision,
		write ? ['rfn', ...changed] : ['sources'],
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
		const deprecations = await readDeprecations(root);
		const familyOverrides = familyOverridesSchema.parse(
			await readJson(join(root, 'family-overrides.json')),
		);

		const plan = planOwnership(
			await readOwnership(root),
			{
				type: 'community',
				heldMigrations: upstreams.googleFonts.heldMigrations,
			},
			retiredIds(deprecations),
		);
		// Include deletions but never deprecate an unselected family.
		const selected = write
			? new Set(
					[...plan.community].filter((id) => changed.has(`sources/${id}`)),
				)
			: plan.community;

		logger.info('Checking fontsource/font-files', {
			operation: 'registry.check',
			revision,
		});
		const familyIds = await generateFontFiles(
			snapshot,
			root,
			selected,
			createLanguageMatcher(languages),
			plan.reserved,
			(message) => {
				throw new Error(message);
			},
		);

		await applyFamilyOverrides(
			root,
			await listFamilyKeys(root),
			familyOverrides,
			grants,
		);
		await applyDeprecations(
			root,
			familyIds.map((family) => `fontsource/${family}`),
			deprecations,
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
