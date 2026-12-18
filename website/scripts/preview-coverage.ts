import { globSync, readFileSync } from 'node:fs';

import { UnicodeSet } from '@ayuhito/unicode-set';
import * as css from '@ayuhito/unicode-set/css';

import { sourceKey } from '../app/utils/language/source-key.server.ts';

interface Source {
	sha256: string;
	inspection: { unicodeRange: string };
}

// Keep the common coverage in the existing capabilities response. The
// difference is valid regardless of which source the registry previews.
export function previewCoverage() {
	const table: Record<string, string> = {};
	const cwd = new URL('../../registry/data/families/', import.meta.url);
	for (const file of globSync('*/*/family.json', { cwd })) {
		const { sources }: { sources: Source[] } = JSON.parse(
			readFileSync(new URL(file, cwd), 'utf8'),
		);
		if (sources.length < 2) {
			continue;
		}
		const ranges = new Set(
			sources.map((source) => source.inspection.unicodeRange),
		);
		const key = sourceKey(sources);
		if (ranges.size === 1) {
			table[key] = '';
			continue;
		}
		const sets = [...ranges].map((range) => css.parse(range));
		const common = sets.reduce((a, b) => a.intersection(b));
		table[key] = css.format(UnicodeSet.unionAll(sets).difference(common));
	}
	return table;
}
