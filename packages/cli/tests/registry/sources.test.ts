import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, it, vi } from 'vitest';

import {
	loadStaticFontFixture,
	loadVariableFontFixture,
} from '../../../core/tests/font-fixture';
import { cli } from '../../src/commands';

it('inspects an original before submission metadata exists', async ({
	onTestFinished,
}) => {
	const root = await mkdtemp(join(tmpdir(), 'fontsource-inspect-'));
	onTestFinished(() => rm(root, { recursive: true, force: true }));
	const path = join(root, 'recursive.ttf');
	await writeFile(path, loadVariableFontFixture());
	await expect(cli('inspect', path)).resolves.toMatchObject({
		variable: true,
		axes: expect.arrayContaining([
			expect.objectContaining({ tag: 'wght', min: 300, max: 1000 }),
		]),
		unicodeRange: expect.stringContaining('U+'),
	});
});

it('verifies local originals, license and unambiguous variants without a registry', async ({
	onTestFinished,
}) => {
	vi.stubGlobal('fetch', vi.fn());
	const root = await mkdtemp(join(tmpdir(), 'fontsource-verify-'));
	onTestFinished(() => rm(root, { recursive: true, force: true }));
	const dir = join(root, 'abel');
	await mkdir(join(dir, 'files'), { recursive: true });
	const original = 'files/regular.ttf';
	await writeFile(join(dir, original), loadStaticFontFixture());
	const metadata = {
		id: 'abel',
		family: 'Abel',
		classifications: ['sans-serif'],
		license: { id: 'OFL-1.1', url: 'https://openfontlicense.org' },
		sourceFiles: [{ path: original }],
	};
	const save = () =>
		writeFile(join(dir, 'metadata.json'), JSON.stringify(metadata));
	await save();
	const license = join(dir, 'license.txt');
	await writeFile(license, 'SIL OPEN FONT LICENSE');
	await expect(cli('verify', dir)).rejects.toThrow('incomplete OFL');
	await copyFile(
		new URL(
			'../../../../registry/data/families/google/abel/license.txt',
			import.meta.url,
		),
		license,
	);
	await expect(cli('verify', dir)).resolves.toEqual({
		id: 'abel',
		originals: 1,
		static: ['400 normal'],
		variable: [],
	});
	await writeFile(
		join(dir, 'metadata.json'),
		JSON.stringify({ ...metadata, sampleText: { short: '字' } }),
	);
	await expect(cli('verify', dir)).rejects.toThrow(
		'U+5B57 missing from sources/abel/files/regular.ttf',
	);
	await save();
	const extra = 'files/duplicate.ttf';
	await copyFile(join(dir, original), join(dir, extra));
	await expect(cli('verify', dir)).rejects.toThrow('declare every source file');
	metadata.sourceFiles.push({ path: extra });
	await save();
	await expect(cli('verify', dir)).rejects.toThrow('ambiguous');
	expect(fetch).not.toHaveBeenCalled();
});
