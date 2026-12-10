import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import { createFontContext, inspectFont } from '@fontsource-utils/core';

import { PackageOutputSchema } from '../../api/shared/package-output.ts';

// Compare the files consumers actually receive, not the unprocessed registry source.
const {
	positionals: [directory],
	values: { entry, subset, baseline },
} = parseArgs({
	allowPositionals: true,
	options: {
		entry: { type: 'string', default: 'index.css' },
		subset: { type: 'string', default: 'latin' },
		baseline: { type: 'string' },
	},
});
if (!directory) {
	throw new Error('Specify an unpacked v6 package directory');
}
const manifest = PackageOutputSchema.parse(
	JSON.parse(await readFile(join(directory, 'manifest.json'), 'utf8')),
);
const faces = manifest.entrypoints[entry]
	?.map((i) => manifest.faces[i])
	.filter((f) => f.subset === subset && !f.sliceIndex);
if (faces?.length !== 1) {
	throw new Error(`Expected one named ${subset} face in ${entry}`);
}
const [face] = faces;
if (!['normal', 'italic'].includes(face.style)) {
	throw new Error('Use a normal or italic entrypoint for this comparison');
}
const axes = new Map(
	face.axes?.map((a) => [
		a.tag,
		a.min === a.max ? String(a.min) : `${a.min}..${a.max}`,
	]),
);
if (face.style === 'italic') {
	axes.set('ital', '1');
}
if (
	!axes.has('wght') &&
	typeof face.weight === 'number' &&
	face.weight !== 400
) {
	axes.set('wght', String(face.weight));
}
const tags = [...axes.keys()].sort(
	(a, b) =>
		Number(/^[A-Z]/.test(a)) - Number(/^[A-Z]/.test(b)) || (a < b ? -1 : 1),
);
const query =
	manifest.family +
	(tags.length
		? `:${tags.join(',')}@${tags.map((t) => axes.get(t)).join(',')}`
		: '');
const cssUrl = `https://fonts.googleapis.com/css2?${new URLSearchParams({ family: query, display: 'swap' })}`;
async function fetchOk(url: string) {
	const res = await fetch(url, {
		headers: {
			'User-Agent':
				'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
		},
		signal: AbortSignal.timeout(30000),
	});
	if (!res.ok) {
		throw new Error(`${url}: ${res.status}`);
	}
	return res;
}
const css = await (await fetchOk(cssUrl)).text();
const urls = [
	...css.matchAll(/\/\*\s*([^*]+?)\s*\*\/\s*@font-face\s*\{([^}]+)\}/g),
]
	.filter((m) => m[1] === subset)
	.map(
		(m) =>
			m[2].match(
				/src:\s*url\((https:\/\/fonts\.gstatic\.com\/[^)]+\.woff2)\)/,
			)?.[1],
	);
if (urls.length !== 1 || !urls[0]) {
	throw new Error(`No unambiguous Google WOFF2 for ${query} / ${subset}`);
}
const source = face.sources.find((s) => s.format === 'woff2');
if (!source) {
	throw new Error('Missing candidate WOFF2');
}
const ctx = createFontContext();
try {
	const inspect = async (bytes: Uint8Array) => {
		const { axes, tables, features, unicodeRanges, glyphs, fontVersion } =
			await inspectFont(ctx, bytes);
		return {
			bytes: bytes.length,
			sha256: createHash('sha256').update(bytes).digest('hex'),
			axes,
			tables,
			features,
			unicodeRanges,
			glyphs,
			fontVersion,
		};
	};
	const google = await inspect(
		new Uint8Array(await (await fetchOk(urls[0])).arrayBuffer()),
	);
	const candidate = await inspect(
		await readFile(join(directory, 'files', source.filename)),
	);
	const missing = (a: string[], b: string[]) => a.filter((x) => !b.includes(x));
	const removedImports = baseline
		? missing(
				(await readdir(baseline)).filter((p) => p.endsWith('.css')),
				await readdir(directory),
			)
		: undefined;
	const missingTables = missing(google.tables, candidate.tables),
		missingGSUB = missing(google.features.gsub, candidate.features.gsub),
		missingGPOS = missing(google.features.gpos, candidate.features.gpos);
	console.log(
		JSON.stringify(
			{
				entry,
				subset,
				cssUrl,
				googleUrl: urls[0],
				filename: source.filename,
				removedImports,
				missingTables,
				missingGSUB,
				missingGPOS,
				google,
				candidate,
			},
			null,
			2,
		),
	);
	if (
		removedImports?.length ||
		missingTables.length ||
		missingGSUB.length ||
		missingGPOS.length ||
		JSON.stringify(google.axes) !== JSON.stringify(candidate.axes)
	) {
		process.exitCode = 1;
	}
} finally {
	ctx.destroy();
}
