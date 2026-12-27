import { UnicodeSet } from '@ayuhito/unicode-set';
import type { FontRef, StyleValue } from '@glypht/core';

import type { FontContext } from './context';
import {
	axisRange,
	type FontInspectionAxis,
	inspectFontAxes,
} from './inspection/axes';
import { normalizeFontBuffer } from './normalize';

export type { FontInspectionAxis } from './inspection/axes';

export type FontInspection = {
	familyName: string;
	subfamilyName: string;
	fontVersion: string | null;
	glyphs: number;
	weight: number | { min: number; max: number; default: number };
	style: 'normal' | 'italic' | 'oblique';
	axes: FontInspectionAxis[];
	coverage: UnicodeSet;
	features: {
		gsub: string[];
		gpos: string[];
	};
	tables: string[];
};

type SfntTable = {
	recordOffset: number;
	offset: number;
	length: number;
};

type SfntFace = {
	fontVersion: string | null;
	glyphs: number;
	features: FontInspection['features'];
	tables: string[];
};

// A tag is a 4-byte ASCII string, so we can read it as 4 bytes and convert to string.
const readTag = (data: DataView, offset: number): string =>
	String.fromCharCode(
		data.getUint8(offset),
		data.getUint8(offset + 1),
		data.getUint8(offset + 2),
		data.getUint8(offset + 3),
	);

// Keep this byte-level decoder instead of TextDecoder. WHATWG "latin1" is
// Windows-1252 and remaps bytes 0x80-0x9F. Its UTF-16 decoder also replaces
// malformed code units, consumes odd trailing bytes as U+FFFD, and strips a
// leading BOM. Here unsupported platform strings remain byte-preserving, while
// Unicode and Windows strings preserve raw UTF-16 code units and ignore an odd
// trailing byte.
const decodeName = (bytes: Uint8Array, platform: number): string => {
	if (platform === 0 || platform === 3) {
		const codeUnits = new Uint16Array(Math.floor(bytes.byteLength / 2));
		const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

		// Read the bytes as big-endian UTF-16 code units.
		for (let index = 0; index < codeUnits.length; index += 1) {
			codeUnits[index] = view.getUint16(index * 2);
		}

		let value = '';

		// Convert the code units to a string in chunks to avoid stack overflow for large strings.
		for (let offset = 0; offset < codeUnits.length; offset += 0x8000) {
			value += String.fromCharCode(
				...codeUnits.subarray(offset, offset + 0x8000),
			);
		}

		return value;
	}

	let value = '';
	for (let offset = 0; offset < bytes.length; offset += 0x8000) {
		value += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
	}

	return value;
};

// Prefer Windows US-English, then Unicode, then any Windows, then anything else.
const versionScore = (platform: number, language: number): number => {
	if (platform === 3 && language === 0x0409) {
		return 0;
	}
	if (platform === 0) {
		return 1;
	}
	if (platform === 3) {
		return 2;
	}
	return 3;
};

// Read the font version string from the 'name' table, looking for the name ID 5 (version string).
const readFontVersion = (
	buffer: Uint8Array,
	data: DataView,
	offset: number,
	length: number,
): string | null => {
	if (length < 6 || offset + length > buffer.byteLength) {
		return null;
	}

	const count = data.getUint16(offset + 2);
	const storageOffset = data.getUint16(offset + 4);
	const recordsOffset = offset + 6;
	const stringsOffset = offset + storageOffset;
	let bestScore = Number.POSITIVE_INFINITY;
	let bestValue: string | null = null;

	for (let index = 0; index < count; index += 1) {
		const recordOffset = recordsOffset + index * 12;
		if (recordOffset + 12 > offset + length) {
			break;
		}
		if (data.getUint16(recordOffset + 6) !== 5) {
			continue;
		}

		const platform = data.getUint16(recordOffset);
		const language = data.getUint16(recordOffset + 4);
		const stringLength = data.getUint16(recordOffset + 8);
		const stringOffset = stringsOffset + data.getUint16(recordOffset + 10);
		if (stringOffset + stringLength > offset + length) {
			continue;
		}

		const value = decodeName(
			buffer.subarray(stringOffset, stringOffset + stringLength),
			platform,
		)
			.replaceAll('\0', '')
			.trim();
		if (!value) {
			continue;
		}

		const score = versionScore(platform, language);
		if (score < bestScore) {
			bestScore = score;
			bestValue = value;
		}
	}

	return bestValue;
};

const tableRange = (
	table: SfntTable,
	offset: number,
	length: number,
	label: string,
): number => {
	const start = table.offset + offset;
	if (
		offset < 0 ||
		length < 0 ||
		start + length > table.offset + table.length
	) {
		throw new Error(`Invalid ${label} range`);
	}
	return start;
};

const readLayoutFeatures = (
	data: DataView,
	table: SfntTable | undefined,
	tag: 'GSUB' | 'GPOS',
): string[] => {
	if (!table) {
		return [];
	}
	tableRange(table, 0, 10, tag);

	const featureListOffset = data.getUint16(table.offset + 6);
	const featureList = tableRange(
		table,
		featureListOffset,
		2,
		`${tag} FeatureList`,
	);

	const featureCount = data.getUint16(featureList);
	const records = tableRange(
		table,
		featureListOffset + 2,
		featureCount * 6,
		`${tag} FeatureList`,
	);
	const featureTags = new Set<string>();
	for (let index = 0; index < featureCount; index += 1) {
		const record = records + index * 6;
		const featureOffset = data.getUint16(record + 4);
		const feature = tableRange(
			table,
			featureListOffset + featureOffset,
			4,
			`${tag} Feature`,
		);
		const lookupCount = data.getUint16(feature + 2);
		tableRange(
			table,
			featureListOffset + featureOffset + 4,
			lookupCount * 2,
			`${tag} Feature lookups`,
		);
		featureTags.add(readTag(data, record));
	}
	return Array.from(featureTags).sort();
};

/** Read the directory of a single, uncompressed OpenType face. */
export const readSfntTables = (buffer: Uint8Array) => {
	if (buffer.byteLength < 12) {
		throw new Error('Invalid SFNT file');
	}

	const data = new DataView(
		buffer.buffer,
		buffer.byteOffset,
		buffer.byteLength,
	);
	if (readTag(data, 0) === 'ttcf') {
		throw new Error('Font collections are not supported');
	}

	const numTables = data.getUint16(4);
	const records = new Map<string, SfntTable>();

	for (let index = 0; index < numTables; index += 1) {
		const recordOffset = 12 + index * 16;
		if (recordOffset + 16 > buffer.byteLength) {
			throw new Error('Invalid SFNT table directory');
		}

		const tag = readTag(data, recordOffset);
		const tableOffset = data.getUint32(recordOffset + 8);
		const tableLength = data.getUint32(recordOffset + 12);
		if (tableOffset + tableLength > buffer.byteLength) {
			throw new Error(`Invalid SFNT table range for ${tag}`);
		}
		records.set(tag, {
			recordOffset,
			offset: tableOffset,
			length: tableLength,
		});
	}
	return { data, records };
};

export function inspectSubsetTables(buffer: Uint8Array) {
	const { records } = readSfntTables(buffer);
	const allZero = ({ offset, length }: SfntTable) =>
		buffer.subarray(offset, offset + length).every((byte) => byte === 0);
	const loca = records.get('loca');
	const colr = records.get('COLR');

	return {
		// Both short and long loca offsets are all zero when no glyph has data.
		emptyOutlines: records.has('glyf') && !!loca?.length && allZero(loca),
		// HarfBuzz may leave just a zeroed COLR v0 header after removing
		// the last color glyph and its palette. Never discard paint records.
		emptyColor: !records.has('CPAL') && colr?.length === 14 && allZero(colr),
	};
}

/** Identify a single color source, not a combined or incomplete font. */
export function inspectColorTechnology(bytes: Uint8Array) {
	const { records, data } = readSfntTables(bytes);
	const colr = records.get('COLR');
	const palette = records.has('CPAL');
	if (records.has('SVG ')) {
		return !colr && !palette ? 'color-SVG' : undefined;
	}
	if (colr && palette && data.getUint16(tableRange(colr, 0, 2, 'COLR')) === 1) {
		return 'color-COLRv1';
	}
}

const readSfntFace = (buffer: Uint8Array): SfntFace => {
	const { data, records } = readSfntTables(buffer);
	const name = records.get('name');
	const fontVersion = name
		? readFontVersion(buffer, data, name.offset, name.length)
		: null;
	const maxp = records.get('maxp');
	if (!maxp) {
		throw new Error('Font is missing the maxp table');
	}
	tableRange(maxp, 0, 6, 'maxp');

	return {
		fontVersion,
		glyphs: data.getUint16(maxp.offset + 4),
		features: {
			gsub: readLayoutFeatures(data, records.get('GSUB'), 'GSUB'),
			gpos: readLayoutFeatures(data, records.get('GPOS'), 'GPOS'),
		},
		tables: [...records.keys()].sort(),
	};
};

const styleValue = (value: StyleValue): number =>
	value.type === 'single' ? value.value : value.value.defaultValue;

const inspectFace = (font: FontRef, sfnt: SfntFace): FontInspection => {
	const weight = font.styleValues.weight;

	const italic = styleValue(font.styleValues.italic);
	const slant = styleValue(font.styleValues.slant);

	return {
		familyName: font.familyName,
		subfamilyName: font.subfamilyName,
		fontVersion: sfnt.fontVersion,
		glyphs: sfnt.glyphs,
		weight: weight.type === 'single' ? weight.value : axisRange(weight.value),
		style: italic >= 0.5 ? 'italic' : slant === 0 ? 'normal' : 'oblique',
		axes: inspectFontAxes(font),
		coverage: new UnicodeSet(font.unicodeRanges),
		features: sfnt.features,
		tables: sfnt.tables,
	};
};

/** Inspect one single-face font source without retaining it in the context. */
export const inspectFont = async (
	ctx: FontContext,
	buffer: Uint8Array,
): Promise<FontInspection> => {
	const normalizedBuffer = await normalizeFontBuffer(ctx, buffer);
	const sfnt = readSfntFace(normalizedBuffer);
	const fonts = await ctx.glyphtContext.loadFonts([normalizedBuffer]);

	try {
		if (fonts.length !== 1 || !fonts[0]) {
			throw new Error('Expected one font face');
		}
		return inspectFace(fonts[0], sfnt);
	} finally {
		await Promise.all(fonts.map((font) => font.destroy()));
	}
};
