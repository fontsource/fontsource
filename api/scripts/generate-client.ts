import { writeFile } from 'node:fs/promises';

import { createClient } from '@hey-api/openapi-ts';

import { openapi } from '../worker/src/app.ts';

const schema = openapi.schema;
await writeFile(
	'../packages/api/openapi.json',
	`${JSON.stringify(schema, null, 2)}\n`,
);

await createClient({
	// Hey API treats CSS as a Blob, but its Fetch runtime decodes text/* as strings.
	input: JSON.parse(
		JSON.stringify(schema).replaceAll(
			/"text\/css(?:; charset=utf-8)?":/g,
			'"text/plain":',
		),
	),
	output: {
		path: '../packages/api/src/generated',
		tsConfigPath: '../packages/api/tsconfig.json',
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
