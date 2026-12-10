import { createHash } from 'node:crypto';
import { glob, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { parseGoogleFamily } from './google.ts';
import { codepointsToRanges } from './nam.ts';
import type { SubsetDefinition } from './schema.ts';

const cssUrl = (family: string) =>
	`https://fonts.googleapis.com/css2?${new URLSearchParams({ family: `${family}:wght@400`, display: 'swap' })}`;

// Frozen compatibility floor, not a web slice definition. Union of the cmaps of
// all 41 static *-emoji-*-normal.woff2 files in the six v5.3.1 npm packages.
const legacyNamedEmoji =
	'U+D,U+20-7E,U+A0-FF,U+102-103,U+131,U+152-153,U+2BB-2BC,U+2C6,U+2DA,U+2DC,U+300-301,U+303-304,U+308-309,U+323,U+329,U+2009,U+200B,U+200D,U+2013-2014,U+2018-201A,U+201C-201E,U+2022,U+2026,U+2032-2033,U+2039-203A,U+2044,U+20AC,U+2122,U+2191,U+2193-2199,U+2212,U+2215,U+2600,U+2620,U+262E,U+2639-263A,U+2648-2653,U+2665,U+26A0-26A1,U+26CE,U+2705,U+2708,U+270D,U+270F,U+2728,U+274C,U+FEFF,U+1F310,U+1F31E,U+1F320,U+1F33C,U+1F355,U+1F382,U+1F3A8,U+1F3AF,U+1F3C5,U+1F3E0,U+1F440-1F441,U+1F444,U+1F446,U+1F44D-1F44E,U+1F451,U+1F47B,U+1F47D,U+1F48E,U+1F496,U+1F4A5,U+1F4A9,U+1F4D6,U+1F4E3,U+1F525,U+1F552,U+1F609,U+1F60D,U+1F632,U+1F635,U+1F643,U+1F6F8,U+1F984,U+1F996,U+1F9E9,U+1FA90,U+1FAAB';

function parseRanges(ranges: string) {
	const points: number[] = [];
	for (const token of ranges.split(',')) {
		const match = /^U\+([0-9a-f]{1,6})(?:-([0-9a-f]{1,6}))?$/i.exec(
			token.trim(),
		);
		if (!match) {
			throw new Error(`Invalid Google CSS range: ${token}`);
		}
		const start = Number.parseInt(match[1], 16),
			end = Number.parseInt(match[2] ?? match[1], 16);
		if (end < start || end > 0x10ffff) {
			throw new Error(`Invalid Google CSS range: ${token}`);
		}
		for (let cp = start; cp <= end; cp++) {
			points.push(cp);
		}
	}
	return points;
}

// Numbered faces in a mixed emoji family are the emoji slices. CJK also uses
// numbered faces, so never infer their meaning from a filename alone.
const parseEmojiCSS = (css: string, family: string) => {
	const groups = new Map<number, number[]>();
	for (const [, block] of css.matchAll(/@font-face\s*\{([^{}]+)\}/g)) {
		if (block.match(/font-family:\s*'([^']+)'/)?.[1] !== family) {
			throw new Error(`Unexpected CSS family for ${family}`);
		}
		const url = block.match(
			/src:\s*url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/,
		)?.[1];
		if (!url) {
			throw new Error(`Missing Google font URL for ${family}`);
		}
		const number = url.match(/\.(\d+)\.woff2$/)?.[1];
		if (!number) {
			continue;
		}
		const points = parseRanges(
			block.match(/unicode-range:\s*([^;]+);/)?.[1] ?? '',
		);
		const index = Number(number) + 1; // Zero is reserved for the unsliced named import.
		if (groups.has(index)) {
			throw new Error(`Duplicate Google slice ${number}`);
		}
		groups.set(index, points);
	}
	if (!groups.size) {
		throw new Error(`No numbered emoji faces for ${family}`);
	}
	const points = [...groups.values()].flat();
	const web: SubsetDefinition = {
		ranges: codepointsToRanges(points),
		slices: [...groups]
			.sort(([a], [b]) => a - b)
			.map(([id, points]) => ({
				id: String(id),
				ranges: codepointsToRanges(points),
			})),
		source: {
			upstream: 'googleFontsCss',
			url: cssUrl(family),
			sha256: createHash('sha256').update(css).digest('hex'),
		},
	};
	return {
		web,
		named: {
			source: web.source,
			ranges: codepointsToRanges([...points, ...parseRanges(legacyNamedEmoji)]),
		},
	};
};

export async function readEmojiDefinitions(directory: string) {
	const result = new Map<string, SubsetDefinition>();
	for (const name of await readdir(directory).catch(
		(e: NodeJS.ErrnoException) => {
			if (e.code === 'ENOENT') {
				return [];
			}
			throw e;
		},
	)) {
		if (!name.endsWith('.css')) {
			continue;
		}
		const css = await readFile(join(directory, name), 'utf8');
		const family = css.match(/font-family:\s*'([^']+)'/)?.[1];
		if (
			!family ||
			`${family.toLowerCase().replaceAll(' ', '-')}.css` !== name
		) {
			throw new Error(`Unexpected Google CSS snapshot ${name}`);
		}
		const definition = parseEmojiCSS(css, family);
		const key = `${name.slice(0, -4)}-emoji`;
		result.set(key, definition.named);
		result.set(`${key}-web`, definition.web);
	}
	return result;
}

if (import.meta.main) {
	const [repo, root] = process.argv.slice(2);
	if (!root) {
		throw new Error(
			'Expected checked-out Google Fonts repository and registry data directory',
		);
	}
	for await (const path of glob('{ofl,apache,ufl}/*/METADATA.pb', {
		cwd: repo,
	})) {
		const raw = await readFile(join(repo, path), 'utf8');
		if (!raw.includes('"emoji"')) {
			continue;
		}
		const family = parseGoogleFamily(raw);
		if (
			!family.subsets.includes('emoji') ||
			!family.subsets.some((s) => s !== 'menu' && s !== 'emoji')
		) {
			continue;
		}
		if (
			family.subsets.some((s) =>
				[
					'japanese',
					'korean',
					'chinese-hongkong',
					'chinese-simplified',
					'chinese-traditional',
				].includes(s),
			)
		) {
			throw new Error(`Ambiguous numbered faces: ${family.name}`);
		}
		const response = await fetch(cssUrl(family.name), {
			headers: {
				'User-Agent':
					'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
			},
			signal: AbortSignal.timeout(30000),
		});
		if (!response.ok) {
			throw new Error(`${family.name}: CSS ${response.status}`);
		}
		const css = await response.text();
		parseEmojiCSS(css, family.name);
		const dir = join(root, 'google-web');
		await mkdir(dir, { recursive: true });
		await writeFile(
			join(dir, `${family.name.toLowerCase().replaceAll(' ', '-')}.css`),
			css,
		);
	}
}
