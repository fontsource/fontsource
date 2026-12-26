import { readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';

import { UnicodeSet } from '@ayuhito/unicode-set';
import * as css from '@ayuhito/unicode-set/css';
import {
	type SubsetDefinition,
	subsetDefinitionSchema,
} from '@fontsource-utils/formats/family';

import { assertScalars } from '../families/coverage.ts';
import type { GitSnapshot } from '../git.ts';
import { compareStrings, sha256, writeJson } from '../shared.ts';
import { loadProtoType, parseProto } from './protobuf.ts';

interface SlicingStrategyProto {
	subsets: Array<{ codepoints: number[] }>;
}

const slicingStrategyProto = loadProtoType(
	'./proto/nam-slicing.proto',
	'SlicingStrategy',
);

export const parseNam = (source: string): UnicodeSet => {
	const codepoints: number[] = [];
	for (const [index, rawLine] of source.split('\n').entries()) {
		const line = rawLine.trim();
		if (!line || line.startsWith('#')) {
			continue;
		}
		const match = line.match(/^0x([0-9a-f]+)(?:\s|$)/i);
		if (!match?.[1]) {
			throw new Error(`Invalid NAM line ${index + 1}: ${line}`);
		}
		codepoints.push(Number.parseInt(match[1], 16));
	}
	return assertScalars(new UnicodeSet(codepoints), 'NAM');
};

export const parseSlices = (source: string): UnicodeSet[] => {
	const strategy = parseProto<SlicingStrategyProto>(
		slicingStrategyProto,
		source,
	);
	// Google stores the lowest-priority slice first; delivery order is reversed.
	return strategy.subsets
		.reverse()
		.map(({ codepoints }) =>
			assertScalars(new UnicodeSet(codepoints), 'NAM slice'),
		);
};

export const generateNam = async (
	snapshot: GitSnapshot,
	root: string,
	supplemental?: ReadonlyMap<string, SubsetDefinition>,
): Promise<string[]> => {
	const definitions = new Map(supplemental);

	for (const path of snapshot.paths) {
		const nam = /^Lib\/gfsubsets\/data\/([^/]+)_unique-glyphs\.nam$/.exec(path);
		const sliced = /^slices\/([^/]+)_default\.txt$/.exec(path);
		const name = nam?.[1] ?? sliced?.[1];
		if (!name) {
			continue;
		}
		const id = name.replaceAll('_', '-') + (sliced ? '-web' : '');
		const contents = snapshot.read(path);
		const text = contents.toString('utf8');
		const slices = sliced ? parseSlices(text) : undefined;
		const coverage = slices ? UnicodeSet.unionAll(slices) : parseNam(text);
		definitions.set(id, {
			unicodeRange: css.format(coverage),
			slices: slices?.map((slice, index) => ({
				id: String(index + 1),
				unicodeRange: css.format(slice),
			})),
			source: subsetDefinitionSchema.shape.source.parse({
				upstream: 'namFiles',
				revision: snapshot.lastChanged(path).revision,
				path,
				sha256: sha256(contents),
			}),
		});
	}

	if (definitions.size === 0) {
		throw new Error('No NAM definitions found');
	}
	const subsetDirectory = join(root, 'subsets');
	const ids = [...definitions.keys()].sort(compareStrings);
	for (const id of ids) {
		await writeJson(join(subsetDirectory, `${id}.json`), definitions.get(id));
	}

	for (const filename of await readdir(subsetDirectory)) {
		if (filename.endsWith('.json') && !definitions.has(filename.slice(0, -5))) {
			await rm(join(subsetDirectory, filename));
		}
	}
	return ids;
};
