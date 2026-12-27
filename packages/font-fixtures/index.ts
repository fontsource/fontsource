import { readFileSync } from 'node:fs';

export const loadFontFixture = (filename: string) =>
	new Uint8Array(readFileSync(new URL(`./fonts/${filename}`, import.meta.url)));

export const loadStaticFontFixture = () =>
	loadFontFixture('abel-latin-400-normal.ttf');

export const loadStaticWoff2Fixture = () =>
	loadFontFixture('abel-latin-400-normal.woff2');

export const loadVariableFontFixture = () =>
	loadFontFixture('recursive-latin-full-normal.ttf');

// OTS discards STAT but exits successfully when an axis references a missing name.
export const loadBrokenStatFixture = () => {
	const font = Buffer.from(loadVariableFontFixture());
	const stat = font.readUInt32BE(font.indexOf('STAT') + 8);
	font.writeUInt16BE(32767, stat + 24);
	return font;
};

export const loadCffFontFixture = () => loadFontFixture('synthetic-cff.otf');
