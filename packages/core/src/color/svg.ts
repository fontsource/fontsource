import {
	readSfntTables,
	type SfntTable,
	type Tables,
	tableRange,
} from '../inspection';
import { outlineReader } from '../inspection/glyf';

export interface NativeSvg {
	buffer: Uint8Array;
	documents: SvgDocument[];
}

interface SvgDocument {
	first: number;
	last: number;
	start: number;
	length: number;
}

export function svgDocuments({ data, records }: Tables, svg: SfntTable) {
	const maxp = records.get('maxp');
	if (!maxp) {
		throw new Error('Missing maxp table');
	}
	const glyphs = data.getUint16(tableRange(maxp, 4, 2, 'maxp'));
	const index = data.getUint32(tableRange(svg, 2, 4, 'SVG'));
	const count = data.getUint16(tableRange(svg, index, 2, 'SVG'));
	if (!count) {
		throw new Error('Empty SVG document list');
	}
	const documents: SvgDocument[] = [];
	let previous = -1;
	for (let i = 0; i < count; i++) {
		const record = tableRange(svg, index + 2 + 12 * i, 12, 'SVG');
		const first = data.getUint16(record);
		const last = data.getUint16(record + 2);
		if (first <= previous || first > last || last >= glyphs) {
			throw new Error('Invalid SVG glyph range');
		}
		const offset = data.getUint32(record + 4);
		const length = data.getUint32(record + 8);
		if (!length) {
			throw new Error('Empty SVG document');
		}
		const start = tableRange(svg, index + offset, length, 'SVG document');
		documents.push({ first, last, start, length });
		previous = last;
	}
	return documents;
}

// A whole SVG alternative only needs CPAL if it can reference the palette.
// Keep it for gzip or escaped content rather than trying to interpret XML.
export function needsPalette(buffer: Uint8Array, documents: SvgDocument[]) {
	let remaining = buffer.length;
	return documents.some(({ start, length }) => {
		remaining -= length;
		if (remaining < 0 || buffer[start] === 0x1f) {
			return true;
		}
		// CSS palette variables start with "--". Treat escapes, entities
		// and non-UTF-8 encodings conservatively.
		for (let i = start; i < start + length; i++) {
			const byte = buffer[i];
			if (
				byte === 0 ||
				byte === 0x26 ||
				byte === 0x5c ||
				(byte === 0x2d && buffer[i + 1] === 0x2d)
			) {
				return true;
			}
		}
		return false;
	});
}

// Glypht retains glyph IDs for passthrough tables. Restrict the index to
// retained outlines without rewriting shared XML, references or gzip data.
export function subsetSvg(
	{ buffer, documents }: NativeSvg,
	subset: Uint8Array,
) {
	const tables = readSfntTables(subset);
	const { data, records } = tables;
	const svg = records.get('SVG ');
	const head = records.get('head');
	const maxp = records.get('maxp');
	const outline = outlineReader(tables);
	if (!svg || !head || !maxp || !outline || !records.has('CPAL')) {
		throw new Error('Missing SVG subset tables');
	}
	const glyphs = data.getUint16(tableRange(maxp, 4, 2, 'maxp'));
	const keep = (id: number) => id < glyphs && outline(id) === 'ink';
	const retained = new Map<number, { offset: number; bytes: Uint8Array }>();
	const ranges: SvgDocument[] = [];
	let size = 0;
	for (const { first, last, start, length } of documents) {
		for (let id = first; id <= last; id++) {
			if (!keep(id)) {
				continue;
			}
			const from = id;
			while (id < last && keep(id + 1)) {
				id++;
			}
			let document = retained.get(start);
			if (!document) {
				document = {
					offset: size,
					bytes: buffer.subarray(start, start + length),
				};
				retained.set(start, document);
				size += length;
			} else if (document.bytes.length !== length) {
				throw new Error('Inconsistent shared SVG document length');
			}
			ranges.push({ first: from, last: id, start: document.offset, length });
		}
	}
	if (!ranges.length || size > svg.length) {
		throw new Error('Invalid SVG document data');
	}

	const index = 10;
	const base = 2 + ranges.length * 12;
	const length = index + base + size;
	const table = new Uint8Array((length + 3) & ~3);
	const view = new DataView(table.buffer);
	view.setUint32(2, index);
	view.setUint16(index, ranges.length);
	for (const [i, range] of ranges.entries()) {
		const record = index + 2 + i * 12;
		view.setUint16(record, range.first);
		view.setUint16(record + 2, range.last);
		view.setUint32(record + 4, base + range.start);
		view.setUint32(record + 8, range.length);
	}
	for (const { offset, bytes } of retained.values()) {
		table.set(bytes, index + base + offset);
	}
	return replaceSvg(subset, records, svg, head, table, length);
}

function replaceSvg(
	font: Uint8Array,
	records: Map<string, SfntTable>,
	svg: SfntTable,
	head: SfntTable,
	table: Uint8Array,
	length: number,
) {
	const end = svg.offset + ((svg.length + 3) & ~3);
	const delta = table.length - (end - svg.offset);
	const result = new Uint8Array(font.length + delta);
	result.set(font.subarray(0, svg.offset));
	result.set(table, svg.offset);
	result.set(font.subarray(end), end + delta);
	const out = new DataView(result.buffer);
	for (const { record, offset } of records.values()) {
		if (offset > svg.offset) {
			out.setUint32(record + 8, offset + delta);
		}
	}
	const checksum = (start: number, end: number) => {
		let sum = 0;
		for (let i = start; i < end; i += 4) {
			sum += out.getUint32(i);
		}
		return sum;
	};
	out.setUint32(svg.record + 12, length);
	out.setUint32(
		svg.record + 4,
		checksum(svg.offset, svg.offset + table.length),
	);
	const adjustment = out.getUint32(head.record + 8) + 8;
	out.setUint32(adjustment, 0);
	out.setUint32(adjustment, 0xb1b0afba - checksum(0, result.length));
	return result;
}
