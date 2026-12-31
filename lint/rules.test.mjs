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
		'package.json': [
			JSON.stringify({
				name: 'fixtures',
				dependencies: {
					'@fontsource-utils/testing': '1',
					'@fontsource-utils/font-fixtures': '1',
					'@fontsource-utils/registry': '1',
					msw: '1',
					vitest: '1',
				},
			}),
		],
		'packages/core/package.json': [
			JSON.stringify({
				name: 'example',
				devDependencies: {
					'build-tool': '1',
					'@fontsource-utils/testing': '1',
					'@fontsource-utils/font-fixtures': '1',
				},
			}),
		],
		'packages/core/index.ts': [
			"import '../testing/files.ts'; // error lint/style/noRestrictedImports",
			"import '../font-fixtures/index.ts'; // error lint/style/noRestrictedImports",
			"import '../registry/src/shared.ts'; // error lint/style/noRestrictedImports",
			"import './src/index.ts';",
			"import 'build-tool'; // error lint/correctness/noUndeclaredDependencies",
		],
		'packages/core/src/example.ts': [
			"import 'build-tool'; // error lint/correctness/noUndeclaredDependencies",
		],
		'packages/core/tests/example.test.ts': ["import 'build-tool';"],
		'website/app/utils/client.ts': [
			"import type { Stats } from 'node:fs';",
			"import 'node:fs'; // error lint/correctness/noNodejsModules",
		],
		'website/app/utils/catalog.server.ts': ["import 'node:fs';"],
		'website/app/preview.test.ts': [
			"import { it, vi } from 'vitest';",
			"import { server } from '@fontsource-utils/testing/http';",
			"expect(css).toMatchFileSnapshot('preview.css.snap');",
			"vi.stubGlobal('other', vi.fn());",
			"import { setupServer } from 'msw/node'; // error",
			"vi.stubGlobal('fetch', vi.fn()); // error",
			"vi.spyOn(global, 'fetch'); // error",
			'globalThis.fetch = vi.fn(); // error',
			"globalThis['fetch'] = vi.fn(); // error",
			"global['fetch'] = vi.fn(); // error",
			"import { setTimeout as sleep } from 'node:timers/promises'; // error",
			"import { setImmediate } from 'node:timers/promises';",
			"import * as clock from 'node:timers/promises';",
			'await clock.setTimeout(10); // error',
			'await Promise.all([clock.setTimeout(50)]); // error',
			'await clock.setImmediate();',
			"import delay from 'node:timers/promises';",
			'await delay.setTimeout(10); // error',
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
			"import '../../registry/src/shared.ts'; // error lint/style/noRestrictedImports",
			"import '../../testing/files.ts'; // error lint/style/noRestrictedImports",
			"import '../../font-fixtures/index.ts'; // error lint/style/noRestrictedImports",
			"import '@fontsource-utils/testing/files';",
			"import '@fontsource-utils/font-fixtures';",
			"import '../src/index.ts';",
		],
		'packages/registry/src/build/example.ts': [
			"import { load } from '@fontsource-utils/font-fixtures'; // error",
			"await import('@fontsource-utils/registry/testing/publication'); // error",
			"import { read } from '@fontsource-utils/registry/data';",
			"import '../fixtures/prepared.ts'; // error",
			'const data: unknown = JSON.parse(input);',
			'const result = await response.json<Payload>(); // error',
			'const raw = await response.json<unknown>();',
			'const optional = await response?.json<Payload>(); // error',
			'const optionalRaw = await response?.json<unknown>();',
			'const method = await response.json?.<Payload>(); // error',
			'const both = await response?.json?.<Payload>(); // error',
			'const outgoing = context.json<Payload>(payload);',
			'const validated = schema.parse(await response.json());',
			'const verified = schema.parse(JSON.parse(input));',
			'const view = schema.safeParse(JSON.parse(input));',
			'const wrapped: string = (JSON.parse(input)); // error',
			'const nested: string = (ok || JSON.parse(input)); // error',
			'consume(JSON.parse(input)); // error',
			"import './inventory.test.ts'; // error",
			"import type { T } from './inventory.test'; // error",
			"import '@/features/collection.spec'; // error",
			"export { helper } from './inventory.spec.tsx'; // error",
			"await import('./data.test.mts'); // error",
			"import './fixtures-loader.ts';",
			'const unsafe: Record<string, unknown> = JSON.parse(input); // error',
			'const {version} = JSON.parse(input); // error',
			'function read() { const name: unknown = JSON.parse(input); }',
			'function unsafeRead() { let name: string; name = JSON.parse(input); } // error',
			'const label = JSON.parse(input).name; // error',
			'const first = JSON.parse(input)[0]; // error',
			'const yes = ok ? JSON.parse(input) : null; // error',
			'const no = ok ? null : JSON.parse(input); // error',
			'const typed = JSON.parse(input) satisfies string; // error',
			"const fallback: string = JSON.parse(input) ?? ''; // error",
			'let later: unknown; later = JSON.parse(input); // error',
		],
		'api/worker/src/features/one/example.ts': [
			"import '../two/handler.ts'; // error lint/style/noRestrictedImports",
			"import '../two/operation.ts';",
			"import '../../../../../../packages/formats/src/views.ts'; // error lint/style/noRestrictedImports",
		],
	};
	const expected = [];
	const categories = new Set();
	for (const [path, lines] of Object.entries(fixtures)) {
		for (const [index, line] of lines.entries()) {
			const [, category] = line.split('// error');
			if (category !== undefined) {
				const rule = category.trim() || 'plugin';
				categories.add(rule);
				expected.push(`${path}:${index + 1} ${rule}`);
			}
		}
		const file = join(temp.path, path);
		mkdirSync(dirname(file), { recursive: true });
		writeFileSync(file, lines.join('\n'));
	}
	const result = spawnSync(
		'biome',
		['lint', '--reporter=json', '--max-diagnostics=none', '.'],
		{ cwd: temp.path, encoding: 'utf8' },
	);
	assert.equal(result.status, 1, result.error?.message ?? result.stderr);
	const { diagnostics } = JSON.parse(result.stdout);
	assert.deepEqual(
		diagnostics
			.filter(({ category }) => categories.has(category))
			.map(
				({ location, category }) =>
					`${location.path}:${location.start?.line} ${category}`,
			)
			.sort(),
		expected.sort(),
	);
});
