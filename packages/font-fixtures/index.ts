import { readFileSync } from 'node:fs';

export const loadFontFixture = (filename: string) =>
	new Uint8Array(readFileSync(new URL(`./fonts/${filename}`, import.meta.url)));

export const loadStaticFontFixture = () =>
	loadFontFixture('abel-latin-400-normal.ttf');

export const loadStaticWoff2Fixture = () =>
	loadFontFixture('abel-latin-400-normal.woff2');

export const loadVariableFontFixture = () =>
	loadFontFixture('recursive-latin-full-normal.ttf');

// Repurpose Recursive's MONO axis so a pin changes measurable advances.
export const loadAxisFixture = (tag: string, min: number, max: number) => {
	const font = Buffer.from(loadVariableFontFixture());
	const fvar = font.readUInt32BE(font.indexOf('fvar') + 8);
	const axis = font.indexOf('MONO', fvar);
	font.write(tag, axis);
	font.writeInt32BE(min * 65536, axis + 4);
	font.writeInt32BE(min * 65536, axis + 8);
	font.writeInt32BE(max * 65536, axis + 12);
	return font;
};

// OTS discards STAT but exits successfully when an axis references a missing name.
export const loadBrokenStatFixture = () => {
	const font = Buffer.from(loadVariableFontFixture());
	const stat = font.readUInt32BE(font.indexOf('STAT') + 8);
	font.writeUInt16BE(32767, stat + 24);
	return font;
};

export const loadCffFontFixture = () => loadFontFixture('synthetic-cff.otf');
