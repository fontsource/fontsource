import { glob, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { UnicodeSet } from '@ayuhito/unicode-set';
import * as css from '@ayuhito/unicode-set/css';
import {
	type SubsetDefinition,
	sliceIdSchema,
} from '@fontsource-utils/formats/family';
import { assertScalars } from '@fontsource-utils/providers/coverage';
import { parseGoogleFamily } from '@fontsource-utils/providers/google/metadata';

import { pathExists, sha256 } from '../shared.ts';

const cssUrl = (family: string) =>
	`https://fonts.googleapis.com/css2?${new URLSearchParams({ family: `${family}:wght@400`, display: 'swap' })}`;

function parseRanges(value: string) {
	// Google snapshots list explicit code points and intervals, never wildcards.
	if (!value.trim() || value.includes('?')) {
		throw new Error(`Invalid Google CSS range: ${value}`);
	}
	return assertScalars(css.parse(value.replaceAll(/\s+/gu, ' ')), 'Google CSS');
}

// Numbered faces in a mixed emoji family are the emoji slices. CJK also uses
// numbered faces, so never infer their meaning from a filename alone.
const parseEmojiCSS = (stylesheet: string, family: string) => {
	const groups = new Map<number, UnicodeSet>();
	for (const [, block] of stylesheet.matchAll(/@font-face\s*\{([^{}]+)\}/g)) {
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

	const web: SubsetDefinition = {
		unicodeRange: css.format(UnicodeSet.unionAll(groups.values())),
		slices: [...groups]
			.sort(([a], [b]) => a - b)
			.map(([id, points]) => ({
				id: sliceIdSchema.parse(String(id)),
				unicodeRange: css.format(points),
			})),
		source: {
			upstream: 'googleFontsCss',
			url: cssUrl(family),
			sha256: sha256(stylesheet),
		},
	};
	return {
		web,
		named: { source: web.source, unicodeRange: web.unicodeRange },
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

export async function refreshGoogleEmoji(repo: string, root: string) {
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
