import { hash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
	loadStaticFontFixture,
	loadVariableFontFixture,
} from '@fontsource-utils/font-fixtures';
import { http, server } from '@fontsource-utils/testing/http';
import { onTestFinished, vi } from 'vitest';

import * as catalog from '../src/catalog.ts';

const font = loadStaticFontFixture();
const variable = loadVariableFontFixture();
// Put a discretionary substitution in the fixture, as in Core's retention test.
const offset = Buffer.from(variable).indexOf('dnom');
variable.set(new TextEncoder().encode('dlig'), offset);

const originals = new Map([
	['abel', font],
	['recursive', variable],
	['avara-variable', variable],
]);

// Bind catalog plans to real local font bytes. No test can reach the registry.
export async function project() {
	const root = await mkdtemp(join(tmpdir(), 'fontsource-plugin-'));
	onTestFinished(async () => {
		vi.restoreAllMocks();
		await rm(root, { recursive: true, force: true });
	});
	const lookup = catalog.lookup;
	vi.spyOn(catalog, 'lookup').mockImplementation((name) => {
		const plan = lookup(name);
		const source = plan && originals.get(plan.id);
		if (!plan || !source) {
			return plan;
		}
		const local = structuredClone(plan);
		const sha = hash('sha256', source);
		for (const target of local.targets) {
			target.source = sha;
		}
		return local;
	});
	for (const bytes of new Set(originals.values())) {
		server.use(
			http.get(
				`https://api.fontsource.org/v1/registry/sources/${hash('sha256', bytes)}`,
				() => new Response(bytes),
			),
		);
	}
	return { root, cacheDir: join(root, 'cache') };
}
