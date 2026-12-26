import { join } from 'node:path';

import { parse } from '@ayuhito/unicode-set/css';
import type { FontFace } from '@fontsource-utils/core';
import core from '@fontsource-utils/core/package.json' with { type: 'json' };
import { forEachConcurrent } from '@fontsource-utils/registry-client/concurrency';

import { digest, fontFile, inFlight, read, save } from './cache.ts';
import type { Plan, Prepared } from './catalog.ts';
import type { Usage } from './discover.ts';
import { type Metrics, measure } from './metrics.ts';
import type { FamilyOptions, Options } from './options.ts';
import { select } from './selection.ts';

interface Output<Files = Map<string, Uint8Array>> {
	faces: FontFace[];
	files: Files;
	metrics: Metrics;
}

type Selection = ReturnType<typeof select>;

export function buildKey(selection: Selection) {
	return digest(JSON.stringify([2, core.version, selection]));
}

export function referenceSource(selection: Selection) {
	const regular =
		selection.targets.find(
			(t) =>
				t.style === 'normal' && (t.type === 'variable' || t.weight === 400),
		) ?? selection.targets[0];
	return regular.source;
}

// Fetch each original once or use every file in a pinned WOFF2 set.
async function load(
	cache: string,
	offline: boolean,
	selection: Selection,
	prepared?: Prepared,
) {
	const entries = prepared
		? Object.entries(prepared.hashes)
		: Array.from(
				new Set(selection.targets.map((t) => t.source)),
				(hash) => [hash, hash] as const,
			);
	const files = new Map<string, Uint8Array>();
	let missing = false;
	await forEachConcurrent(entries, async ([name, hash]) => {
		// Skip further downloads on a miss, but let in-flight integrity errors surface.
		if (missing) {
			return;
		}
		const url = prepared && `${prepared.base}/files/${name}`;
		const bytes = await fontFile(cache, hash, offline, url);
		if (bytes) {
			files.set(name, bytes);
		} else {
			missing = true;
		}
	});
	return files;
}

async function compile(
	selection: Selection,
	cache: string,
	offline: boolean,
): Promise<Output> {
	const sources = await load(cache, offline, selection);
	const { compileFont, withFontContext, UnicodeSet } = await import(
		'@fontsource-utils/core'
	);
	const characters =
		typeof selection.characters === 'string'
			? [{ subset: 'custom', codepoints: new UnicodeSet(selection.characters) }]
			: selection.characters.map(({ unicodeRange, ...rest }) => ({
					...rest,
					codepoints: parse(unicodeRange),
				}));
	const result = await withFontContext((ctx) =>
		compileFont(ctx, {
			...selection,
			characters,
			targets: selection.targets.map((target) => {
				const source = sources.get(target.source);
				if (!source) {
					throw new Error('Missing font source');
				}
				return { ...target, source };
			}),
		}),
	);
	if (!result.faces.length) {
		throw new Error('No characters available for the requested selection');
	}
	const files = new Map<string, Uint8Array>();
	for (const { filename, content } of result.fonts) {
		files.set(filename.slice('files/'.length), content);
	}
	return {
		faces: result.faces,
		files,
		metrics: await measure(join(cache, 'sources', referenceSource(selection))),
	};
}

// A checksum covers the complete compiled result, never a partial build.
async function cachedBuild(path: string): Promise<Output | undefined> {
	const stored = await read(path);
	if (!stored) {
		return;
	}
	const data = stored.subarray(64);
	if (digest(data) !== stored.toString('ascii', 0, 64)) {
		return;
	}
	const cached: Output<Record<string, string>> = JSON.parse(data.toString());
	const files = new Map<string, Uint8Array>();
	for (const [name, content] of Object.entries(cached.files)) {
		files.set(name, Buffer.from(content, 'base64'));
	}
	return { ...cached, files };
}

export function createCompiler({ offline = false }: Options, cache: string) {
	const building = inFlight<Output>();
	return (plan: Plan, usage: Usage, overrides: FamilyOptions) => {
		const selection = select(plan, usage, overrides);
		const key = buildKey(selection);
		return building(key, async () => {
			// Never use the local compiler cache to validate pinned artifacts.
			const pin = plan.prepared;
			if (pin?.key === key) {
				const files = await load(cache, offline, selection, pin);
				if (files.size === Object.keys(pin.hashes).length) {
					return {
						faces: pin.faces,
						metrics: pin.metrics,
						files,
					};
				}
			}
			const path = join(cache, 'builds', key);
			const cached = await cachedBuild(path);
			if (cached) {
				if (cached.metrics || overrides.metrics !== 'normalize') {
					return cached;
				}
				// Retry missing metrics without recompiling verified binaries.
				const source = referenceSource(selection);
				await fontFile(cache, source, offline);
				cached.metrics = await measure(join(cache, 'sources', source));
				if (!cached.metrics) {
					return cached;
				}
			}
			const result = cached ?? (await compile(selection, cache, offline));
			const files: Record<string, string> = {};
			for (const [name, bytes] of result.files) {
				files[name] = Buffer.from(bytes).toString('base64');
			}
			const data = JSON.stringify({ ...result, files });
			await save(path, digest(data) + data);
			return result;
		});
	};
}
