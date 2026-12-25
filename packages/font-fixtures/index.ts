import { readFileSync } from 'node:fs';

export const loadFontFixture = (filename: string) =>
	new Uint8Array(readFileSync(new URL(`./fonts/${filename}`, import.meta.url)));

export const loadStaticFontFixture = () =>
	loadFontFixture('abel-latin-400-normal.ttf');

export const loadStaticWoff2Fixture = () =>
	loadFontFixture('abel-latin-400-normal.woff2');

export const loadVariableFontFixture = () =>
	loadFontFixture('recursive-latin-full-normal.ttf');

export const loadCffFontFixture = () => loadFontFixture('synthetic-cff.otf');
