import { glob, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { SubsetDefinition } from '../families/schema.ts';
import { pathExists, sha256 } from '../shared.ts';
import { parseGoogleFamily } from './google.ts';
import { codepointsToRanges } from './nam.ts';

const cssUrl = (family: string) =>
	`https://fonts.googleapis.com/css2?${new URLSearchParams({ family: `${family}:wght@400`, display: 'swap' })}`;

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
			sha256: sha256(css),
		},
	};
	return {
		web,
		named: { source: web.source, ranges: web.ranges },
	};
};

export async function readEmojiDefinitions(directory: string) {
	const result = new Map<string, SubsetDefinition>();
	if (!(await pathExists(directory))) {
		return result;
	}
	for (const name of await readdir(directory)) {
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
