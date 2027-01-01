import assert from 'node:assert/strict';
import {
	mkdir,
	mkdtempDisposable,
	readFile,
	symlink,
	writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test as it } from 'node:test';

import {
	loadBrokenStatFixture,
	loadStaticFontFixture,
	loadStaticWoff2Fixture,
} from '@fontsource-utils/font-fixtures';
import {
	checkDirectory,
	checkFont,
	inspectFont,
} from '@fontsource-utils/sanitizer';

it('distinguishes a discarded table from a warning and a rejected font', async () => {
	const font = loadBrokenStatFixture();
	const result = await inspectFont(font);
	assert.deepEqual(result.errors, [
		'ERROR: STAT: Invalid nameID: 32767',
		'ERROR: Table discarded',
	]);
	assert.ok(result.warnings.some((warning) => warning.includes('glyf')));
	await assert.rejects(checkFont(font, 'Recursive'), /Recursive: ERROR: STAT/);
	await checkFont(font, 'Recursive', (bytes, errors) => {
		assert.deepEqual(bytes, font);
		assert.deepEqual(errors, result.errors);
		return true;
	});
	await assert.rejects(
		checkFont(Buffer.from('broken'), 'broken', () => true),
		/ots-sanitize failed/,
	);
});

it('checks every original and nested webfont without rewriting either', async () => {
	await using temp = await mkdtempDisposable(join(tmpdir(), 'ots-'));
	const root = temp.path;
	const original = join(root, 'Regular.ttf');
	const files = join(root, 'files');
	const webfont = join(files, '.Regular.WOFF2');
	await mkdir(files);
	await writeFile(original, loadStaticFontFixture());
	await writeFile(webfont, loadStaticWoff2Fixture());
	await checkDirectory(root);
	assert.deepEqual(
		await readFile(original),
		Buffer.from(loadStaticFontFixture()),
	);
	assert.deepEqual(
		await readFile(webfont),
		Buffer.from(loadStaticWoff2Fixture()),
	);

	await writeFile(webfont, loadStaticFontFixture());
	await assert.rejects(checkDirectory(root), /expected a WOFF2 file/);
});

it('rejects empty directories and links instead of skipping them', async () => {
	await using temp = await mkdtempDisposable(join(tmpdir(), 'ots-'));
	const root = temp.path;
	await assert.rejects(checkDirectory(root), /No TTF/);
	const link = join(root, 'linked');
	await symlink(root, link, 'dir');
	await assert.rejects(checkDirectory(`${link}/`), /Expected directory/);
	await assert.rejects(checkDirectory(root), /Expected regular file/);
});
