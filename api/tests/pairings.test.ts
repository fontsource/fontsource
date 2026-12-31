import { sha256 } from '@fontsource-utils/formats/content';
import type {
	FaceFamily,
	FamilyPairings,
	PairingIndex,
} from '@fontsource-utils/formats/pairings';
import { beforeEach, expect, it } from 'vitest';

import { KV_KEYS } from '../worker/src/constants.ts';
import { dispatch, setupWorkerTest, testEnv } from './helpers.ts';

beforeEach(setupWorkerTest);
const url = '/v1/pairings/example';
const family: FaceFamily = {
	id: 'example',
	name: 'Example',
	classifications: ['display'],
	versions: { static: '6.0.1', variable: '6.0.3' },
	ranges: ['U+0020-007E'],
	sheets: {
		'400.css': {
			weight: '400',
			files: [{ file: 'example-normal.woff2', bytes: 10, range: 0 }],
		},
		'wght.css': {
			weight: '100 800',
			files: [{ file: 'example-wght.woff2', bytes: 18, range: 0 }],
		},
	},
};

async function store(data: PairingIndex | FamilyPairings) {
	const body = JSON.stringify(data);
	const hash = sha256(body);
	await testEnv.REGISTRY.put(`views/sha256/${hash}`, body);
	return hash;
}

async function seed(textVersion = '6.0.2') {
	const example = await store({
		family,
		choices: [{ id: 'text', weight: 400 }],
		language: 'en',
		defaultRole: 'heading',
		body: null,
		heading: [
			{
				weight: 400,
				orders: { default: { candidates: [0] } },
			},
		],
	});
	const text = {
		...family,
		id: 'text',
		name: 'Text',
		classifications: ['serif'],
		versions: { static: '6.0.2' },
		sheets: {
			'400.css': {
				weight: '400',
				files: [{ file: 'text-normal.woff2', bytes: 20, range: 0 }],
			},
		},
	};
	const pairings = await store({
		families: { example },
		companions: { text },
		samples: {
			en: { heading: 'Heading', body: 'Body', groups: { heading: 0, body: 0 } },
		},
	});
	await testEnv.METADATA.put(
		KV_KEYS.publishedPackages,
		JSON.stringify({ example: family.versions, text: { static: textVersion } }),
		{ metadata: { catalog: 'a'.repeat(64), pairings } },
	);
	return example;
}

it('serves pinned companions for the selected role and revalidates the response', async () => {
	await seed();
	const response = await dispatch(`${url}?language=en&weight=613`);
	expect(response.status).toBe(200);
	const result = await response.json();
	expect(result).toMatchObject({
		id: 'example',
		body: null,
		heading: {
			language: 'en',
			anchor: { weight: 613, variable: true, version: '6.0.3' },
			companions: [
				{
					id: 'text',
					version: '6.0.2',
					files: [{ file: 'text-normal.woff2' }],
				},
			],
		},
	});
	expect(JSON.stringify(result)).not.toContain('coverage');
	expect(response.headers.get('Cache-Control')).toContain('public');
	const etag = response.headers.get('etag');
	expect(etag).toBeTruthy();
	const conditional = await dispatch(`${url}?language=en&weight=613`, {
		headers: { 'If-None-Match': etag ?? '' },
	});
	expect(conditional.status).toBe(304);
	expect(await conditional.text()).toBe('');
	const expanded = await dispatch(`${url}?view=candidates&preferred=hi`);
	expect(await expanded.json()).toMatchObject({
		heading: { language: 'en', companions: [{ coverage: 'U+0020-007E' }] },
	});
	const explicit = await dispatch(`${url}?language=hi`);
	expect(await explicit.json()).toMatchObject({
		heading: { language: 'hi', anchor: null, companions: [] },
	});
});

it('rejects a cached companion after the publication changes versions', async () => {
	await seed();
	expect((await dispatch(url)).status).toBe(200);
	await seed('6.0.4');
	const response = await dispatch(url);
	expect(response.status).toBe(502);
	expect(response.headers.get('Cache-Control')).toContain('no-store');
});

it('rejects invalid queries, missing families and damaged selected views', async () => {
	const missing = await dispatch(url);
	expect(missing.status).toBe(404);
	const hash = await seed();
	for (const query of [
		'weight=1001',
		'weight=0',
		'language=not%20a%20language',
		'view=raw',
		'italic=2',
	]) {
		expect((await dispatch(`${url}?${query}`)).status, query).toBe(400);
	}
	await testEnv.REGISTRY.put(`views/sha256/${hash}`, '{}');
	const response = await dispatch(url);
	expect(response.status).toBe(502);
	expect(response.headers.get('Cache-Control')).toContain('no-store');
	expect(await response.json()).toEqual({
		status: 502,
		error: 'Bad Gateway. Invalid pairing snapshot.',
	});
});
