import { mkdir, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { brotliCompressSync, constants } from 'node:zlib';

import { processorIdentities } from '@fontsource-utils/registry/artifacts';
import { webPlans } from '@fontsource-utils/registry/web-plans';

import type { PackedPlan, Plan } from '../src/catalog.ts';
import { prepare } from './prepared.ts';

function writeBlock(name: string, data: unknown) {
	return writeFile(
		`dist/${name}.br`,
		brotliCompressSync(JSON.stringify(data), {
			params: { [constants.BROTLI_PARAM_QUALITY]: 5 },
		}),
	);
}

// Ranges and license paragraphs account for most of the uncompressed
// catalog. Store those strings once, even across independently loaded pages.
const strings = new Map<string, number>();
function intern(value: string) {
	const id = strings.get(value) ?? strings.size;
	strings.set(value, id);
	return id;
}

const {
	values: { inputs, artifacts },
} = parseArgs({
	options: { inputs: { type: 'string' }, artifacts: { type: 'string' } },
});
if (Boolean(inputs) !== Boolean(artifacts)) {
	throw new Error(
		'Provide both --inputs and --artifacts to pin prepared fonts',
	);
}
const plans: Plan[] = await webPlans();
if (inputs && artifacts) {
	const { processor } = await processorIdentities();
	let count = 0;
	for (const plan of plans) {
		const prepared = await prepare(plan, processor, inputs, artifacts);
		if (prepared) {
			plan.prepared = prepared;
			count++;
		}
	}
	if (!count) {
		throw new Error(
			'No matching prepared fonts. Check the frozen inputs and artifact build.',
		);
	}
	console.info(`Pinned prepared fonts for ${count} families`);
}
await mkdir('dist', { recursive: true });

// Emit only the editor-facing projection. Keep the large literal unions out
// of the runtime bundle and share the same declaration between adapters.
function union(values: (string | number)[]) {
	return (
		[...new Set(values)].map((value) => JSON.stringify(value)).join(' | ') ||
		'never'
	);
}
const families = plans.map(({ family, characters, features, targets }) => {
	const axes = new Map(
		targets.flatMap((t) =>
			t.type === 'variable' ? Object.entries(t.axes) : [],
		),
	);
	const weights = targets.flatMap((t) =>
		t.type === 'static' ? [t.weight] : [],
	);
	const ranges = Array.from(
		axes,
		([tag, { min, max, default: initial }]) =>
			`/** ${tag}: ${min}–${max}, default ${initial}. */\n${JSON.stringify(tag)}?: Axis;`,
	);
	return `${JSON.stringify(family)}: [${union(characters.map((c) => c.subset))}, ${union(features)}, ${ranges.length ? `{\n${ranges.join('\n')}\n}` : 'never'}, ${union(targets.map((t) => t.style))}, ${axes.has('wght') ? 'number' : union(weights)}];`;
});
await writeFile(
	'dist/families.d.ts',
	`type Axis = number | [number, number];\nexport interface Families {\n${families.join('\n')}\n}\n`,
);
const index = new Map<string, number>();
const pageSize = 128;
for (let start = 0; start < plans.length; start += pageSize) {
	const page = start / pageSize;
	const packed: PackedPlan[] = plans
		.slice(start, start + pageSize)
		.map(({ characters, license, ...plan }) => {
			const name = plan.family.toLowerCase();
			if (index.has(name)) {
				throw new Error(`Ambiguous font family: ${name}`);
			}
			index.set(name, page);
			return {
				...plan,
				license: license.split('\n\n').map(intern),
				characters: characters.map(({ unicodeRange, ...range }) => ({
					...range,
					unicodeRange: intern(unicodeRange),
				})),
			};
		});
	await writeBlock(`plans-${page}`, packed);
}
await writeBlock('strings', [...strings.keys()]);
await writeFile('dist/names.json', JSON.stringify([...index]));
