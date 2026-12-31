import {
	readSfntTables,
	type SfntTable,
	type Tables,
	tableRange,
} from '../inspection';
import { type Outline, outlineReader } from '../inspection/glyf';
import { type NativeSvg, needsPalette, svgDocuments } from './svg';

// Some fonts give spaces a paint graph made entirely of empty outlines.
// Only waive missing artwork when every branch is demonstrably empty.
// Treat unknown, cyclic or unusually deep paint graphs as potentially visible.
function blankPaint(
	data: DataView,
	colr: SfntTable,
	outline: (id: number) => Outline,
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
			return outline(data.getUint16(at(paint + 4, 2))) === 'empty'; // PaintGlyph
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

function paintCoverage(tables: Tables, svg?: Uint8Array) {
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
			return { svg: false, outlines: false };
		}
		for (let i = 0; i < count; i++) {
			if (data.getUint16(legacy + i * 6) !== data.getUint16(start + i * 6)) {
				return { svg: false, outlines: false };
			}
		}
	}
	const outline = outlineReader(tables);
	const blank = outline && blankPaint(data, colr, outline);
	let hasOutline = false;
	let missingOutline = false;
	let svgCoversPaint = !!svg;
	for (let i = 0; i < count; i++) {
		const record = start + i * 6;
		const id = data.getUint16(record);
		if (id === 0) {
			continue; // .notdef is not a text glyph
		}
		const state = outline?.(id);
		if (
			state === 'empty' &&
			!svg?.[id] &&
			blank?.(list + data.getUint32(record + 2))
		) {
			continue;
		}
		if (!svg?.[id]) {
			svgCoversPaint = false;
		}
		if (state === 'ink') {
			hasOutline = true;
		} else {
			missingOutline = true;
		}
	}
	if (hasOutline || missingOutline) {
		return {
			svg: svgCoversPaint,
			outlines: !missingOutline,
		};
	}
	return;
}

function hasBitmap({ records }: Tables) {
	return records.has('CBDT') || records.has('sbix') || records.has('EBDT');
}

type ColorSource =
	| { kind: 'svg' }
	| { kind: 'colr'; svgCoverage: 'none' | 'partial' | 'unknown' }
	| {
			kind: 'colr';
			svgCoverage: 'complete';
			svg: NativeSvg;
			outlinesCoverPaint: boolean;
			hasTrueType: boolean;
			usesPalette?: boolean;
	  };

/** Inspect the original glyph IDs once, before subsetting can renumber them. */
export function inspectColorSource(
	buffer: Uint8Array,
): ColorSource | undefined {
	const tables = readSfntTables(buffer);
	const { records } = tables;
	if (hasBitmap(tables)) {
		return;
	}
	const svg = records.get('SVG ');
	if (!records.has('COLR')) {
		return svg ? { kind: 'svg' } : undefined;
	}
	if (!svg) {
		// Without SVG, only emitted subsets need a coverage check.
		return { kind: 'colr', svgCoverage: 'none' };
	}
	let documents: NativeSvg['documents'];
	try {
		documents = svgDocuments(tables, svg);
	} catch {
		// Optional artwork may be unusable even when COLR and outlines are valid.
		return { kind: 'colr', svgCoverage: 'none' };
	}
	const covered = new Uint8Array(65536);
	for (const { first, last } of documents) {
		covered.fill(1, first, last + 1);
	}
	const coverage = paintCoverage(tables, covered);
	if (!coverage?.svg) {
		return { kind: 'colr', svgCoverage: coverage ? 'partial' : 'unknown' };
	}
	const hasTrueType = records.has('glyf');
	return {
		kind: 'colr',
		svgCoverage: 'complete',
		svg: { buffer, documents },
		outlinesCoverPaint: coverage.outlines,
		hasTrueType,
		// SVG with outlines always carries the palette. Only scan otherwise.
		usesPalette:
			!coverage.outlines && hasTrueType
				? needsPalette(buffer, documents)
				: undefined,
	};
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
	const coverage =
		!svg && colr && !hasBitmap(tables) ? paintCoverage(tables) : undefined;
	if (svg) {
		svgDocuments(tables, svg);
	}
	return {
		svgOnly: !!svg && !colr,
		colrv1: !!coverage,
		outlinesCoverPaint: coverage?.outlines,
		hasColor: !!(
			colr &&
			palette &&
			(coverage || data.getUint16(tableRange(colr, 2, 2, 'COLR')))
		),
		// Both short and long loca offsets are all zero when no glyph has data.
		emptyOutlines: records.has('glyf') && !!loca?.length && allZero(loca),
		// HarfBuzz may leave just a zeroed COLR v0 header after removing
		// the last color glyph and its palette. Never discard paint records.
		emptyColor: !palette && colr?.length === 14 && allZero(colr),
	};
}
