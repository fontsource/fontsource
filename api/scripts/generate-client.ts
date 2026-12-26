import { execFileSync } from 'node:child_process';
import { mkdtempDisposable, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import { createClient } from '@hey-api/openapi-ts';

import { openapi } from '../worker/src/app.ts';

const sdk = join(import.meta.dirname, '../../packages/api');
const generated = 'src/generated';
const document = 'openapi.json';

async function generate(directory: string) {
	const schema = JSON.stringify(openapi.schema, null, 2);
	await writeFile(join(directory, document), `${schema}\n`);

	await createClient({
		// Hey API treats CSS as a Blob, but its Fetch runtime decodes text/* as strings.
		input: JSON.parse(
			schema.replaceAll(/"text\/css(?:; charset=utf-8)?":/g, '"text/plain":'),
		),
		output: {
			path: join(directory, generated),
			tsConfigPath: join(sdk, 'tsconfig.json'),
			module: { extension: '.ts' },
		},
		plugins: [
			'@hey-api/typescript',
			{
				name: '@hey-api/client-fetch',
				baseUrl: 'https://api.fontsource.org',
				throwOnError: true,
			},
			{
				name: '@hey-api/sdk',
				paramsStructure: 'flat',
				responseStyle: 'data',
			},
		],
	});
}

const { values } = parseArgs({ options: { check: { type: 'boolean' } } });
if (values.check) {
	// Compare whole trees, including extra files, without touching the index or checkout.
	await using temp = await mkdtempDisposable(join(tmpdir(), 'fontsource-sdk-'));
	await generate(temp.path);
	for (const path of [document, generated]) {
		try {
			execFileSync(
				'git',
				[
					'diff',
					'--no-index',
					'--name-status',
					'--no-ext-diff',
					'--',
					join(sdk, path),
					join(temp.path, path),
				],
				{ stdio: 'inherit' },
			);
		} catch (cause) {
			throw new Error(
				'SDK differs or could not be compared. Run mise run generate-sdk to regenerate.',
				{ cause },
			);
		}
	}
} else {
	await generate(sdk);
}
