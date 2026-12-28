import { type SfntTable, type Tables, tableRange } from '../inspection';

export interface SvgDocument {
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
