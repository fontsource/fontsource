import { lstat, readdir, readFile } from 'node:fs/promises';
import { basename, join, relative, resolve } from 'node:path';

import { type FontContext, withFontContext } from '@fontsource-utils/core';
import {
	automaticSubsets,
	compileFamily,
	planFamily,
} from '@fontsource-utils/registry/family';
import {
	createLanguageMatcher,
	inspectSources,
	normalizeText,
	parseSubmission,
	submissionVariants,
} from '@fontsource-utils/registry/submissions';

import languages from '../../../registry/data/languages.json' with {
	type: 'json',
};
import arabic from '../../../registry/data/subsets/arabic.json' with {
	type: 'json',
};
import armenian from '../../../registry/data/subsets/armenian.json' with {
	type: 'json',
};
import bengali from '../../../registry/data/subsets/bengali.json' with {
	type: 'json',
};
import brahmi from '../../../registry/data/subsets/brahmi.json' with {
	type: 'json',
};
import chinese_simplified from '../../../registry/data/subsets/chinese-simplified.json' with {
	type: 'json',
};
import chinese_traditional from '../../../registry/data/subsets/chinese-traditional.json' with {
	type: 'json',
};
import coptic from '../../../registry/data/subsets/coptic.json' with {
	type: 'json',
};
import cyrillic from '../../../registry/data/subsets/cyrillic.json' with {
	type: 'json',
};
import cyrillic_ext from '../../../registry/data/subsets/cyrillic-ext.json' with {
	type: 'json',
};
import devanagari from '../../../registry/data/subsets/devanagari.json' with {
	type: 'json',
};
import georgian from '../../../registry/data/subsets/georgian.json' with {
	type: 'json',
};
import greek from '../../../registry/data/subsets/greek.json' with {
	type: 'json',
};
import greek_ext from '../../../registry/data/subsets/greek-ext.json' with {
	type: 'json',
};
import gujarati from '../../../registry/data/subsets/gujarati.json' with {
	type: 'json',
};
import gurmukhi from '../../../registry/data/subsets/gurmukhi.json' with {
	type: 'json',
};
import hebrew from '../../../registry/data/subsets/hebrew.json' with {
	type: 'json',
};
import japanese from '../../../registry/data/subsets/japanese.json' with {
	type: 'json',
};
import kannada from '../../../registry/data/subsets/kannada.json' with {
	type: 'json',
};
import khmer from '../../../registry/data/subsets/khmer.json' with {
	type: 'json',
};
import korean from '../../../registry/data/subsets/korean.json' with {
	type: 'json',
};
import latin from '../../../registry/data/subsets/latin.json' with {
	type: 'json',
};
import latin_ext from '../../../registry/data/subsets/latin-ext.json' with {
	type: 'json',
};
import malayalam from '../../../registry/data/subsets/malayalam.json' with {
	type: 'json',
};
import newa from '../../../registry/data/subsets/newa.json' with {
	type: 'json',
};
import runic from '../../../registry/data/subsets/runic.json' with {
	type: 'json',
};
import sinhala from '../../../registry/data/subsets/sinhala.json' with {
	type: 'json',
};
import tamil from '../../../registry/data/subsets/tamil.json' with {
	type: 'json',
};
import telugu from '../../../registry/data/subsets/telugu.json' with {
	type: 'json',
};
import thaana from '../../../registry/data/subsets/thaana.json' with {
	type: 'json',
};
import thai from '../../../registry/data/subsets/thai.json' with {
	type: 'json',
};
import tifinagh from '../../../registry/data/subsets/tifinagh.json' with {
	type: 'json',
};
import vietnamese from '../../../registry/data/subsets/vietnamese.json' with {
	type: 'json',
};
import {
	assertPackageLicense,
	digest,
	writePackage,
} from './render/package.ts';
import { stage } from './storage.ts';

// Keep local builds offline, using the same NAM inputs as hosted builds.
const definitions: Record<string, { ranges: string[][] }> = {
	latin,
	cyrillic,
	greek,
	arabic,
	hebrew,
	devanagari,
	thai,
	tamil,
	sinhala,
	malayalam,
	khmer,
	bengali,
	gurmukhi,
	kannada,
	gujarati,
	telugu,
	armenian,
	georgian,
	brahmi,
	thaana,
	tifinagh,
	newa,
	coptic,
	runic,
	korean,
	japanese,
	'chinese-simplified': chinese_simplified,
	'chinese-traditional': chinese_traditional,
	'latin-ext': latin_ext,
	vietnamese,
	'cyrillic-ext': cyrillic_ext,
	'greek-ext': greek_ext,
};

async function readSubmission(
	ctx: FontContext,
	directory: string,
	bytes?: Map<string, Uint8Array>,
) {
	let modified = 0;

	const root = resolve(directory);
	const id = basename(root);
	const document = async (name: string) => {
		const path = join(root, name);
		const file = await lstat(path);
		modified = Math.max(modified, file.mtimeMs);
		if (!file.isFile()) {
			throw new Error(`Expected regular file: ${path}`);
		}
		return readFile(path, 'utf8');
	};
	const metadata = parseSubmission(
		id,
		JSON.parse(await document('metadata.json')),
	);
	const license = normalizeText(await document('license.txt'));
	assertPackageLicense(
		{ id, provider: 'fontsource' },
		metadata.license.id,
		license,
	);
	const files = join(root, 'files');
	if (!(await lstat(files)).isDirectory()) {
		throw new Error(`Expected directory: ${files}`);
	}
	const paths: string[] = [];
	for (const entry of await readdir(files, {
		recursive: true,
		withFileTypes: true,
	})) {
		if (entry.isDirectory()) {
			continue;
		}
		const path = relative(root, join(entry.parentPath, entry.name)).replaceAll(
			'\\',
			'/',
		);
		if (!entry.isFile()) {
			throw new Error(`Expected regular font file: ${path}`);
		}
		paths.push(path);
	}
	const inspected = await inspectSources(ctx, metadata, paths, async (path) => {
		const file = join(root, path);
		const content = await readFile(file);
		if (bytes) {
			bytes.set(digest(content), content);
			modified = Math.max(modified, (await lstat(file)).mtimeMs);
		}
		return content;
	});
	const variants = submissionVariants(metadata, inspected);
	return { metadata, license, modified, variants, ...inspected };
}

export function verifySubmission(directory: string) {
	return withFontContext(async (ctx) => {
		const {
			metadata: { id },
			sources,
			variants,
		} = await readSubmission(ctx, directory);
		return {
			id,
			originals: sources.length,
			static:
				variants.static?.map(({ weight, style }) => `${weight} ${style}`) ?? [],
			variable:
				variants.variable?.map(({ axisKey, style }) => `${axisKey} ${style}`) ??
				[],
		};
	});
}

export function buildSubmission(directory: string, out: string) {
	return stage(out, (temporary) =>
		withFontContext(async (ctx) => {
			const bytes = new Map<string, Uint8Array>();
			const { metadata, license, modified, variants, sources, coverage } =
				await readSubmission(ctx, directory, bytes);
			const family = {
				id: metadata.id,
				family: metadata.family,
				provider: 'fontsource',
				classifications: metadata.classifications,
				license: { ...metadata.license, text: license },
				sourceModified: new Date(modified).toISOString().slice(0, 10),
				distribution: { ...variants, characters: { type: 'all' as const } },
				sources: sources.map(({ sha256, inspection: { axes } }) =>
					axes.length
						? { sha256, type: 'variable' as const, axes }
						: { sha256, type: 'static' as const },
				),
			};
			const selected = automaticSubsets({
				...family,
				languages:
					metadata.languages ?? createLanguageMatcher(languages)(coverage),
			});
			const subsets = Object.fromEntries(
				[...selected].map((id) => [
					id,
					{ id, ranges: definitions[id].ranges as [string, string][] },
				]),
			);
			for (const kind of ['static', 'variable'] as const) {
				if (!variants[kind]?.length) {
					continue;
				}
				const variable = kind === 'variable';
				const result = await compileFamily(
					ctx,
					planFamily(family, subsets, kind),
					bytes,
				);
				await writePackage(
					join(temporary, kind, metadata.id),
					family,
					result,
					variable,
				);
			}
		}),
	);
}
