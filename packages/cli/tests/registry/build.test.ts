import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

import {
	abelFixture,
	mockPreparedRegistry,
} from '@fontsource-utils/registry/testing';
import { expect, it } from 'vitest';

import { cli } from '../../src/commands';
import { createCliWorkspace } from '../fixtures/registry';

it('builds a complete package from prepared artifacts', async () => {
	const root = await createCliWorkspace();
	const { source, snapshot } = abelFixture();
	const [family] = snapshot.families;
	family.provider = 'google';
	family.license = {
		id: 'OFL-1.1',
		url: 'https://openfontlicense.org',
		// As in historical Libertinus snapshots, not a credit to display.
		attribution: '???.',
		text: await readFile(
			new URL(
				'../../../../registry/data/families/google/abel/license.txt',
				import.meta.url,
			),
			'utf8',
		),
	};
	family.distribution.characters.subsets.push({
		id: 'symbols',
		definition: 'symbols',
	});
	const [prepared] = await mockPreparedRegistry(root, {
		source,
		snapshot: {
			...snapshot,
			subsets: {
				latin: { id: 'latin', ranges: [['41', '41']] },
				symbols: { id: 'symbols', ranges: [['42', '42']] },
			},
		},
	});
	const out = join(root, 'packages');
	await cli('build', 'abel', '--out', out);
	const directory = join(out, 'static/abel');
	const files = (await readdir(directory, { recursive: true })).sort();
	const text = (file: string) => readFile(join(directory, file), 'utf8');
	// Keep the entire file list, but show each distinct stylesheet only once.
	const css = new Map<string, string[]>();
	for (const file of files.filter((name) => name.endsWith('.css'))) {
		const content = await text(file);
		css.set(content, [...(css.get(content) ?? []), file]);
	}
	const inventory: { metadata: unknown; manifest: unknown } = JSON.parse(
		await readFile(join(out, 'inventory/static/abel.json'), 'utf8'),
	);
	expect(await text('LICENSE')).toBe(family.license.text);
	expect({
		files,
		descriptor: JSON.parse(await text('package.json')),
		metadata: inventory.metadata,
		manifest: inventory.manifest,
		readme: await text('README.md'),
		types: await text('index.d.css.ts'),
		css: [...css].map(([content, filenames]) => ({ filenames, content })),
	}).toMatchSnapshot({
		descriptor: { fontsource: expect.stringMatching(/^[a-f0-9]{64}$/) },
	});

	const invalid = join(root, 'invalid');
	for (const [id, text, error] of [
		['Apache-2.0', family.license.text, 'incomplete Apache license'],
		[
			'OFL-1.1',
			'Google Inc.\n\nThis Font Software is licensed under the SIL Open Font License.',
			'legacy license attribution',
		],
		[
			'OFL-1.1',
			'Copyright Example\nSIL OPEN FONT LICENSE Version 1.1 - 26 February 2007\n-------\nDISCLAIMER',
			'incomplete OFL license',
		],
	] as const) {
		prepared.metadata.license = { ...family.license, id, text };
		await expect(cli('build', 'abel', '--out', invalid)).rejects.toThrow(error);
		await expect(readdir(invalid)).rejects.toMatchObject({ code: 'ENOENT' });
	}
});
