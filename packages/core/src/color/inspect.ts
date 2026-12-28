import {
	readSfntTables,
	type SfntTable,
	type Tables,
	tableRange,
} from '../inspection';
import type { FontSource } from '../types';
import {
	needsPalette,
	type SvgDocument,
	svgDocuments,
	writeSvgSubset,
} from './svg';

// A nonempty glyf table may contain only color layers. Inspect the base
// glyphs themselves, in the same glyph ID space as the paint records.
function outlineReader({ data, records }: Tables) {
	const head = records.get('head');
	const loca = records.get('loca');
	const glyf = records.get('glyf');
	if (!head || !loca || !glyf) {
		return;
	}
	const long = data.getInt16(tableRange(head, 50, 2, 'head'));
	if (long !== 0 && long !== 1) {
		return;
	}
	const offset = (id: number) =>
		long
			? data.getUint32(tableRange(loca, id * 4, 4, 'loca'))
			: data.getUint16(tableRange(loca, id * 2, 2, 'loca')) * 2;
	return (id: number) => {
		const start = offset(id);
		const length = offset(id + 1) - start;
		if (!length) {
			return false;
		}
		const glyph = tableRange(glyf, start, length, 'glyf');
		if (length < 10) {
			throw new Error('Invalid glyph header');
		}
		return (
			data.getInt16(glyph) !== 0 &&
			data.getInt16(glyph + 2) < data.getInt16(glyph + 6) &&
			data.getInt16(glyph + 4) < data.getInt16(glyph + 8)
		);
	};
}

// Some fonts give spaces a paint graph made entirely of empty outlines.
// Only waive missing artwork when every branch is demonstrably empty.
// Treat unknown, cyclic or unusually deep paint graphs as potentially visible.
function blankPaint(
	data: DataView,
	colr: SfntTable,
	hasOutline: (id: number) => boolean,
) {
	const at = (offset: number, length: number) =>
		tableRange(colr, offset, length, 'COLR');
	const layers = data.getUint32(at(18, 4));
	let remaining = 65536;
	function blank(paint: number, depth = 0): boolean {
		if (!paint || depth >= 32 || --remaining < 0) {
			return false;
		}
		const format = data.getUint8(at(paint, 1));
		const child = (offset: number) => {
			const address = at(paint + offset, 3);
			const distance =
				data.getUint16(address) * 256 + data.getUint8(address + 2);
			return distance !== 0 && blank(paint + distance, depth + 1);
		};
		if (format === 10) {
			return !hasOutline(data.getUint16(at(paint + 4, 2))); // PaintGlyph
		}
		if (format >= 12 && format <= 31) {
			return child(1); // transforms
		}
		if (format === 32) {
			return child(1) && child(5); // PaintComposite
		}
		if (format !== 1) {
			return false;
		}
		const count = data.getUint8(at(paint + 1, 1));
		if (!count) {
			return true;
		}
		const first = data.getUint32(at(paint + 2, 4));
		if (!layers || first + count > data.getUint32(at(layers, 4))) {
			return false;
		}
		for (let i = first; i < first + count; i++) {
			const offset = data.getUint32(at(layers + 4 + i * 4, 4));
			if (!offset || !blank(layers + offset, depth + 1)) {
				return false;
			}
		}
		return true;
	}
	return blank;
}

function colorBases(tables: Tables, svg?: Uint8Array) {
	const { data, records } = tables;
	const colr = records.get('COLR');
	if (
		!colr ||
		!records.has('CPAL') ||
		data.getUint16(tableRange(colr, 0, 2, 'COLR')) !== 1
	) {
		return;
	}
	const list = data.getUint32(tableRange(colr, 14, 4, 'COLR'));
	if (!list) {
		return;
	}
	const count = data.getUint32(tableRange(colr, list, 4, 'COLR'));
	if (!count) {
		return;
	}
	const start = tableRange(colr, list + 4, count * 6, 'COLR');
	// Dropping COLR removes both versions. If the sorted v0 and v1 base
	// records differ, we cannot prove coverage from the v1 paints alone.
	const legacyCount = data.getUint16(tableRange(colr, 2, 2, 'COLR'));
	if (legacyCount) {
		const legacy = tableRange(
			colr,
			data.getUint32(tableRange(colr, 4, 4, 'COLR')),
			legacyCount * 6,
			'COLR',
		);
		if (legacyCount !== count) {
			return { covered: false, canUseOutlines: false };
		}
		for (let i = 0; i < count; i++) {
			if (data.getUint16(legacy + i * 6) !== data.getUint16(start + i * 6)) {
				return { covered: false, canUseOutlines: false };
			}
		}
	}
	const outline = outlineReader(tables);
	const blank = outline && blankPaint(data, colr, outline);
	let hasOutline = false;
	let missingOutline = false;
	let covered = !!svg;
	for (let i = 0; i < count; i++) {
		const record = start + i * 6;
		const id = data.getUint16(record);
		if (id === 0) {
			continue; // .notdef is not a text glyph
		}
		const ink = outline?.(id);
		if (!ink && !svg?.[id] && blank?.(list + data.getUint32(record + 2))) {
			continue;
		}
		if (!svg?.[id]) {
			covered = false;
		}
		if (ink) {
			hasOutline = true;
		} else {
			missingOutline = true;
		}
	}
	if (hasOutline || missingOutline) {
		return {
			covered,
			canUseOutlines: hasOutline && !missingOutline,
		};
	}
}

// Glypht retains the original glyph IDs for passthrough tables. Keep only
// document ranges with retained base outlines. Shared XML (including gzip
// and cross-glyph references) stays byte-for-byte intact.
export function subsetSvg(source: NativeSvg, subset: Uint8Array) {
	const tables = readSfntTables(subset);
	const { data, records } = tables;
	const maxp = records.get('maxp');
	const hasOutline = outlineReader(tables);
	if (!maxp || !hasOutline || !records.has('CPAL')) {
		throw new Error('Missing SVG subset tables');
	}
	const glyphs = data.getUint16(tableRange(maxp, 4, 2, 'maxp'));
	return writeSvgSubset(
		source.buffer,
		source.documents,
		subset,
		records,
		(id) => id < glyphs && hasOutline(id),
	);
}

function hasBitmap({ records }: Tables) {
	return records.has('CBDT') || records.has('sbix') || records.has('EBDT');
}

export interface NativeSvg {
	buffer: Uint8Array;
	documents: SvgDocument[];
}

/** Inspect an original, uncompressed SFNT before glyph IDs change during subsetting. */
export function inspectColorSource(buffer: Uint8Array) {
	const tables = readSfntTables(buffer);
	const { records } = tables;
	if (hasBitmap(tables)) {
		return;
	}
	const colr = records.has('COLR');
	const svg = records.get('SVG ');
	if (!svg) {
		// Only emitted COLRv1 subsets need an outline check.
		return colr ? { previewOutlines: true } : undefined;
	}
	if (!colr) {
		return { svgOnly: true };
	}
	let documents: SvgDocument[];
	try {
		documents = svgDocuments(tables, svg);
	} catch {
		// Optional artwork can be unusable even when COLR and the outlines
		// are valid. SVG that we actually emit is always checked below.
		return { previewOutlines: true };
	}
	const covered = new Uint8Array(65536);
	for (const { first, last } of documents) {
		covered.fill(1, first, last + 1);
	}
	const bases = colorBases(tables, covered);
	if (bases?.covered) {
		if (bases.canUseOutlines) {
			return { nativeSvg: { buffer, documents } };
		}
		if (records.has('glyf')) {
			return { split: true, keepPalette: needsPalette(buffer, documents) };
		}
	}
	return { previewOutlines: bases && !bases.covered };
}

export function inspectSubsetTables(buffer: Uint8Array) {
	const tables = readSfntTables(buffer);
	const { data, records } = tables;
	const allZero = ({ offset, length }: SfntTable) =>
		buffer.subarray(offset, offset + length).every((byte) => byte === 0);
	const loca = records.get('loca');
	const colr = records.get('COLR');
	const palette = records.has('CPAL');
	const svg = records.get('SVG ');
	const bases =
		!svg && colr && !hasBitmap(tables) ? colorBases(tables) : undefined;
	let tech: FontSource['tech'];
	if (svg) {
		svgDocuments(tables, svg);
		if (!colr) {
			tech = 'color-SVG';
		}
	} else if (bases) {
		tech = 'color-COLRv1';
	}
	return {
		tech,
		canUseOutlines: bases?.canUseOutlines,
		hasColor: !!(
			colr &&
			palette &&
			(bases || data.getUint16(tableRange(colr, 2, 2, 'COLR')))
		),
		// Both short and long loca offsets are all zero when no glyph has data.
		emptyOutlines: records.has('glyf') && !!loca?.length && allZero(loca),
		// HarfBuzz may leave just a zeroed COLR v0 header after removing
		// the last color glyph and its palette. Never discard paint records.
		emptyColor: !palette && colr?.length === 14 && allZero(colr),
	};
}
