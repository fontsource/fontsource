import { readFileSync } from 'node:fs';

export const loadFontFixture = (filename: string) =>
	new Uint8Array(readFileSync(new URL(`./fonts/${filename}`, import.meta.url)));

export const loadStaticFontFixture = () =>
	loadFontFixture('abel-latin-400-normal.ttf');

export const loadStaticWoff2Fixture = () =>
	loadFontFixture('abel-latin-400-normal.woff2');

export const loadVariableFontFixture = () =>
	loadFontFixture('recursive-latin-full-normal.ttf');

// Face sources name files relative to the package's files/ directory.
export function fontBytes(
	fonts: readonly { filename: string; content: Uint8Array }[],
	filename: string,
) {
	const file = fonts.find((font) => font.filename === `files/${filename}`);
	if (!file) {
		throw new Error(`Missing font: ${filename}`);
	}
	return file.content;
}

// Return a writable view of a table in an uncompressed fixture or decoded subset.
export function fontTable(bytes: Uint8Array, tag: string) {
	const font = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const count = font.readUInt16BE(4);
	for (let i = 0; i < count; i++) {
		const record = 12 + i * 16;
		if (font.toString('ascii', record, record + 4) === tag) {
			const start = font.readUInt32BE(record + 8);
			return font.subarray(start, start + font.readUInt32BE(record + 12));
		}
	}
	throw new Error(`Missing font table: ${tag}`);
}

// In these single-character subsets the selected glyph follows .notdef.
export const subsetAdvance = (bytes: Uint8Array) =>
	fontTable(bytes, 'hmtx').readUInt16BE(4);

export function svgDocumentRecords(bytes: Uint8Array) {
	const svg = fontTable(bytes, 'SVG ');
	const list = svg.subarray(svg.readUInt32BE(2));
	return Array.from({ length: list.readUInt16BE(0) }, (_, i) => {
		const start = 2 + i * 12;
		return list.subarray(start, start + 12);
	});
}

// Repurpose Recursive's MONO axis so a pin changes measurable advances.
export const loadAxisFixture = (tag: string, min: number, max: number) => {
	const font = loadVariableFontFixture();
	const fvar = fontTable(font, 'fvar');
	const axis = fvar.indexOf('MONO');
	fvar.write(tag, axis);
	fvar.writeInt32BE(min * 65536, axis + 4);
	fvar.writeInt32BE(min * 65536, axis + 8);
	fvar.writeInt32BE(max * 65536, axis + 12);
	return font;
};

// OTS discards STAT but exits successfully when an axis references a missing name.
export const loadBrokenStatFixture = () => {
	const font = loadVariableFontFixture();
	fontTable(font, 'STAT').writeUInt16BE(32767, 24);
	return font;
};

export const loadCffFontFixture = () => loadFontFixture('synthetic-cff.otf');
