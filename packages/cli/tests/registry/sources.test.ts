import {
	copyFile,
	mkdir,
	mkdtempDisposable,
	readFile,
	writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
	loadStaticFontFixture,
	loadVariableFontFixture,
} from '@fontsource-utils/font-fixtures';
import '@fontsource-utils/testing/http';
import { expect, it, vi } from 'vitest';

import { cli } from '../../src/commands';

it('inspects an original before submission metadata exists', async () => {
	await using temp = await mkdtempDisposable(
		join(tmpdir(), 'fontsource-inspect-'),
	);
	const root = temp.path;
	const path = join(root, 'recursive.ttf');
	await writeFile(path, loadVariableFontFixture());
	const inspection = await cli('inspect', path, '--json');
	expect(inspection).toMatchSnapshot({
		unicodeRange: expect.stringContaining('U+'),
	});
});

it('verifies local originals, license and unambiguous variants without a registry', async () => {
	await using temp = await mkdtempDisposable(
		join(tmpdir(), 'fontsource-verify-'),
	);
	const root = temp.path;
	const dir = join(root, 'abel');
	await mkdir(join(dir, 'files'), { recursive: true });
	const original = 'files/regular.ttf';
	await writeFile(join(dir, original), loadStaticFontFixture());
	const metadata = {
		id: 'abel',
		family: 'Abel',
		classifications: ['sans-serif', 'display'],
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
	const canonicalLicense = await readFile(license, 'utf8');
	await writeFile(license, canonicalLicense.trimEnd().replaceAll('\n', '\r\n'));
	const out = join(root, 'dist');
	await cli('build', dir, '--out', out);
	expect(await readFile(join(out, 'static/abel/LICENSE'), 'utf8')).toBe(
		canonicalLicense,
	);
	const { metadata: summary, manifest } = JSON.parse(
		await readFile(join(out, 'inventory/static/abel.json'), 'utf8'),
	);
	expect(summary.category).toBe('display');
	expect(manifest.entrypoints['latin.css']).toBeDefined();
	expect(manifest.entrypoints['full.css']).toBeUndefined();
	await expect(cli('verify', out)).resolves.toEqual({ families: 1 });
	// Normal verification is independent of OTS. A checked preview must fail closed.
	vi.stubEnv('PATH', root);
	try {
		await expect(cli('verify', dir, '--build')).rejects.toThrow(
			'ots-sanitize failed',
		);
	} finally {
		vi.unstubAllEnvs();
	}
	expect(await readFile(join(out, 'static/abel/index.css'), 'utf8')).toContain(
		'woff2',
	);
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
});
