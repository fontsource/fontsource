import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
	cpSync,
	mkdirSync,
	mkdtempDisposableSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test as it } from 'node:test';

// Exercise the actual plugins and their path filters without adding invalid source files to the checkout.
it('enforces workspace and test conventions only where they apply', () => {
	using temp = mkdtempDisposableSync(join(tmpdir(), 'fontsource-lint-'));
	for (const path of ['biome.json', 'lint']) {
		cpSync(path, join(temp.path, path), { recursive: true });
	}
	const fixtures = {
		'website/app/preview.test.ts': [
			"import { it, vi } from 'vitest';",
			"import { server } from '@fontsource-utils/testing/http';",
			"expect(css).toMatchFileSnapshot('preview.css.snap');",
			"vi.stubGlobal('other', vi.fn());",
			"import { setupServer } from 'msw/node'; // error",
			"vi.stubGlobal('fetch', vi.fn()); // error",
			"vi.spyOn(global, 'fetch'); // error",
			'globalThis.fetch = vi.fn(); // error',
			"Object.defineProperty(globalThis, 'fetch', {value: vi.fn()}); // error",
			'await new Promise(resolve => setTimeout(resolve, 10)); // error',
			"expect(css).toMatchFileSnapshot('preview.css'); // error",
			"import { setupServer as setup } from 'msw/node'; // error",
			"await import('msw/node'); // error",
			"import type { SetupServerApi } from 'msw/node';",
			'await timers.setTimeout(100); // error',
			'setTimeout(callback, 100);',
			"it('controlled', async () => {",
			'  vi.useFakeTimers();',
			'  const done = new Promise(resolve => setTimeout(resolve, 50));',
			'  await vi.advanceTimersByTimeAsync(50);',
			'  await done;',
			'});',
		],
		'packages/verifier/src/build.ts': [
			// Allow only the shared consumer build, not all test dependencies.
			'// biome-ignore lint/plugin/no-test-imports: offline consumer',
			"import { buildConsumer } from '@fontsource-utils/testing/consumer';",

			"import { it } from 'vitest'; // error",
		],
		'website/app/preview.stories.tsx': ["import '../stories/fixtures/tools';"],
		'packages/recipes/index.ts': ["import 'vitest'; // error"],
		'packages/sanitizer/check.ts': ["import 'msw'; // error"],
		'packages/catalog/scripts/search.ts': ["import 'msw/node'; // error"],
		'packages/testing/http.ts': ["import { setupServer } from 'msw/node';"],
		'packages/core/tests/css.test.ts': [
			"expect(css).toMatchFileSnapshot('static.css');",
		],
		'packages/registry/src/build/example.ts': [
			"import { load } from '@fontsource-utils/font-fixtures'; // error",
			"await import('@fontsource-utils/registry/testing/publication'); // error",
			"import { read } from '@fontsource-utils/registry/data';",
			"import '../fixtures/prepared.ts'; // error",
		],
		'api/worker/src/features/one/example.ts': [
			"import '../two/handler.ts'; // error",
			"import '../two/operation.ts';",
		],
	};
	const expected = [];
	for (const [path, lines] of Object.entries(fixtures)) {
		for (const [index, line] of lines.entries()) {
			if (line.endsWith('// error')) {
				expected.push(`${path}:${index + 1}`);
			}
		}
		const file = join(temp.path, path);
		mkdirSync(dirname(file), { recursive: true });
		writeFileSync(file, lines.join('\n'));
	}
	const result = spawnSync(
		'biome',
		[
			'lint',
			'--only=plugin',
			'--only=style/noRestrictedImports',
			'--reporter=json',
			'--max-diagnostics=none',
			'.',
		],
		{ cwd: temp.path, encoding: 'utf8' },
	);
	assert.equal(result.status, 1, result.error?.message ?? result.stderr);
	const { diagnostics } = JSON.parse(result.stdout);
	assert.deepEqual(
		diagnostics
			.map(({ location }) => `${location.path}:${location.start?.line}`)
			.sort(),
		expected.sort(),
	);
});
