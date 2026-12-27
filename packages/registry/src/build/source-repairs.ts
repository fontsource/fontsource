import type { FontBuildTarget } from '@fontsource-utils/core';
import { readSfntTables } from '@fontsource-utils/core/inspection';

import revisions from './repair-sources.json' with { type: 'json' };

const repairSources = new Map(Object.entries(revisions));

// Only the reviewed source revisions need workarounds. Never rewrite the
// original bytes: HarfBuzz builds a fresh directory and checksums on export.
export function prepareTarget(
	id: string,
	hash: string,
	target: FontBuildTarget,
): FontBuildTarget {
	if (!repairSources.get(id)?.includes(hash)) {
		return target;
	}
	switch (id) {
		case 'alisia':
		case 'legible-sans':
			// The static sources lack the names referenced by STAT.
			return { ...target, dropTables: ['STAT'] };
		case 'ia-writer-duo': {
			// Pinning axes can remove the broken name references. Keep the
			// valid STAT tables, including the upright weight-only bundle.
			const broken =
				target.type === 'variable'
					? target.style === 'italic' || target.axisKey !== 'wght'
					: target.style === 'italic' && [500, 700].includes(target.weight);
			return broken ? { ...target, dropTables: ['STAT'] } : target;
		}
		case 'curto-serif':
			// The incomplete identity map is equivalent to no avar table.
			return target.type === 'variable'
				? { ...target, dropTables: ['avar'] }
				: target;
		case 'turkelton-two':
			return target.type === 'variable'
				? { ...target, source: withWeightMap(target.source) }
				: target;
		case 'open-sans-condensed':
			return { ...target, source: withKerning(target.source) };
	}
	return target;
}

// Turkelton Two's first axis is wght, whose default is its maximum. Correct
// the unreachable +1 endpoint without losing the negative curve.
function withWeightMap(bytes: Uint8Array) {
	const source = new Uint8Array(bytes);
	const { data, records } = readSfntTables(source);
	const avar = records.get('avar');
	if (
		!avar ||
		avar.length < 50 ||
		data.getUint16(avar.offset + 8) !== 10 ||
		data.getUint32(avar.offset + 46) !== 0x4000fd30
	) {
		throw new Error('Unexpected Turkelton Two weight map');
	}
	data.setInt16(avar.offset + 48, 0x4000);
	return source;
}

// Light and Light Italic have an empty GPOS and a single format-0 kern
// subtable larger than its 16-bit length. Convert the pairs once, before
// subsetting, so HarfBuzz owns glyph pruning, renumbering and compression.
function withKerning(bytes: Uint8Array) {
	const source = Buffer.from(bytes);
	const { records } = readSfntTables(source);
	const kern = records.get('kern');
	const gpos = records.get('GPOS');
	if (
		!kern ||
		!gpos ||
		gpos.length !== 56 ||
		source.readUInt32BE(kern.offset) !== 1 ||
		source.readUInt16BE(kern.offset + 8) !== 1 ||
		kern.length !== 18 + 6 * source.readUInt16BE(kern.offset + 10)
	) {
		throw new Error('Unexpected Open Sans Condensed kerning tables');
	}
	const pairs = new Map<number, number[]>();
	for (let i = kern.offset + 18; i < kern.offset + kern.length; i += 6) {
		const left = source.readUInt16BE(i);
		const row = pairs.get(left) ?? [];
		row.push(source.readUInt16BE(i + 2), source.readUInt16BE(i + 4));
		pairs.set(left, row);
	}

	// PairPos format 1, with an xAdvance adjustment on the first glyph.
	// Sharing identical rows keeps every offset within 16 bits.
	const coverage = [1, pairs.size, ...pairs.keys()];
	const offsets: number[] = [];
	const rows: number[] = [];
	const shared = new Map<string, number>();
	for (const row of pairs.values()) {
		const key = row.join();
		let offset = shared.get(key);
		if (offset === undefined) {
			offset = 10 + 2 * (pairs.size + coverage.length + rows.length);
			shared.set(key, offset);
			rows.push(row.length / 2, ...row);
		}
		offsets.push(offset);
	}
	const words = [
		[1, 0, 10, 30, 44], // GPOS 1.0
		[1, 0x4446, 0x4c54, 8, 4, 0, 0, 0xffff, 1, 0], // DFLT, default language
		[1, 0x6b65, 0x726e, 8, 0, 1, 0], // kern, lookup 0
		[1, 4, 2, 0, 1, 8], // one pair adjustment lookup
		[1, 10 + 2 * pairs.size, 4, 0, pairs.size],
		offsets,
		coverage,
		rows,
	].flat();
	if (words.length * 2 > kern.length) {
		throw new Error('Pair adjustment table exceeds the original kern table');
	}
	// Reuse the discarded table's space in this private HarfBuzz input.
	source.writeUInt32BE(0, kern.recordOffset + 12);
	source.writeUInt32BE(kern.offset, gpos.recordOffset + 8);
	source.writeUInt32BE(words.length * 2, gpos.recordOffset + 12);
	words.forEach((word, i) => source.writeUInt16BE(word, kern.offset + 2 * i));
	return source;
}
