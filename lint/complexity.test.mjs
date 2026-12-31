import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test as it } from 'node:test';

import config from '../biome.json' with { type: 'json' };

// Biome overrides apply to whole files. Recheck those files at the default
// limit so another function cannot quietly inherit a higher allowance.
it('limits complexity exceptions to the existing functions and scores', () => {
	const paths = config.overrides.flatMap(({ linter, includes }) =>
		linter?.rules?.complexity?.noExcessiveCognitiveComplexity ? includes : [],
	);
	using temp = mkdtempDisposableSync(join(tmpdir(), 'fontsource-complexity-'));
	const path = join(temp.path, 'biome.json');
	writeFileSync(
		path,
		JSON.stringify({
			linter: { rules: { complexity: config.linter.rules.complexity } },
		}),
	);
	const result = spawnSync(
		'biome',
		[
			'lint',
			'--only=complexity/noExcessiveCognitiveComplexity',
			'--reporter=json',
			'--max-diagnostics=none',
			'--config-path',
			path,
			...paths,
		],
		{ encoding: 'utf8' },
	);
	assert.equal(result.status, 1, result.error?.message ?? result.stderr);
	const { diagnostics } = JSON.parse(result.stdout);
	const scores = diagnostics
		.map(({ location, message }) => {
			const { path, start, end } = location;
			const line = readFileSync(path, 'utf8').split('\n')[start.line - 1];
			const name = line.slice(start.column - 1, end.column - 1).trim();
			const score = /complexity of (\d+)/.exec(message)?.[1];
			return `${path} ${name} ${score}`;
		})
		.sort();
	assert.deepEqual(scores, [
		'packages/catalog/src/pairings/profile.ts pairingFamily 49',
		'packages/core/src/processor.ts compileFaces 60',
		'packages/distribution/src/v5-imports.ts withLegacyImports 45',
		'packages/publish/src/baseline.ts loadBaseline 52',
		'packages/recipes/index.ts visit 67',
		'packages/recipes/src/archive.ts unpack 44',
		'packages/registry/src/build-artifacts.ts build 69',
		'website/app/components/font-page/CharacterExplorer.tsx => 71',
		'website/app/components/font-page/FamilyAbout.tsx => 54',
		'website/app/components/font-page/FamilyUse.tsx => 41',
		'website/app/features/font-tools/processing.ts => 45',
	]);
});
