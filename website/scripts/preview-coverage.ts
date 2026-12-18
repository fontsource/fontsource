import { globSync, readFileSync } from 'node:fs';
import { basename, dirname } from 'node:path';

import { UnicodeSet } from '@ayuhito/unicode-set';
import * as css from '@ayuhito/unicode-set/css';

import { sourceKey } from '../app/utils/language/source-key.server.ts';
import { previewText } from '../app/utils/preview-text.ts';
import { isRegistryTextSupported } from '../app/utils/registry.ts';

interface Source {
	sha256: string;
	inspection: { unicodeRange: string };
}

// Keep the common coverage in the existing capabilities response. The
// difference is valid regardless of which source the registry previews.
export function previewCoverage() {
	const table: Record<string, string> = {};
	const withoutPangram: string[] = [];
	const cwd = new URL('../../registry/data/families/', import.meta.url);
	for (const file of globSync('*/*/family.json', { cwd })) {
		const { sources, languages }: { sources: Source[]; languages: string[] } =
			JSON.parse(readFileSync(new URL(file, cwd), 'utf8'));
		const ranges = new Set(
			sources.map((source) => source.inspection.unicodeRange),
		);
		const sets = [...ranges].map((range) => css.parse(range));
		const common = sets.reduce((a, b) => a.intersection(b));
		// Discovery cards don't receive the source coverage.
		if (
			languages.includes('en_Latn') &&
			!isRegistryTextSupported(previewText.language.fallback, common)
		) {
			withoutPangram.push(basename(dirname(file)));
		}
		if (sources.length > 1) {
			table[sourceKey(sources)] =
				sets.length === 1
					? ''
					: css.format(UnicodeSet.unionAll(sets).difference(common));
		}
	}
	const specimens: { en_Latn: { title: string } } = JSON.parse(
		readFileSync(
			new URL('../app/generated/specimens.json', import.meta.url),
			'utf8',
		),
	);
	return {
		table,
		englishFallback: {
			families: withoutPangram.sort(),
			text: specimens.en_Latn.title,
		},
	};
}
