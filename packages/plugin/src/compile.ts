import { createRequire } from 'node:module';
import { join } from 'node:path';

import { parse } from '@ayuhito/unicode-set/css';
import type { FontFace } from '@fontsource-utils/core';
import core from '@fontsource-utils/core/package.json' with { type: 'json' };
import { latinCoverage } from '@fontsource-utils/distribution/coverage';
import { forEachConcurrent } from '@fontsource-utils/registry-client/concurrency';
import { z } from 'zod';

import {
	digest,
	errorCode,
	fontFile,
	inFlight,
	read,
	readVerified,
	saveCache,
} from './cache.ts';
import type { Plan, Prepared } from './catalog.ts';
import type { Usage } from './discover.ts';
import { type Metrics, measure } from './metrics.ts';
import type { FamilyOptions, Options } from './options.ts';
import { select } from './selection.ts';

interface Output {
	faces: FontFace[];
	files: Map<string, Uint8Array>;
	metrics: Metrics;
	origin: string;
}

type CachedBuild = z.infer<typeof cachedSchema>;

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

// A restricted subset, static weight or style can drop entire pinned files.
// Re-expand only those filters and require the exact original build key and
// metrics reference. Never substitute a different axis range or feature set.
function matchingPin(
	plan: Plan,
	selection: Selection,
	key: string,
	usage: Usage,
	options: FamilyOptions,
) {
	const pin = plan.prepared;
	if (!pin || key === pin.key) {
		return pin;
	}
	const { styles, subsets, weights } = options;
	const fixed = selection.targets[0].type === 'static';
	if (
		options.characters ||
		options.axes ||
		!(styles || subsets || (fixed && weights))
	) {
		return;
	}
	const full = select(plan, usage, {
		...options,
		styles: undefined,
		subsets: undefined,
		weights: fixed ? undefined : weights,
	});
	if (
		buildKey(full) !== pin.key ||
		referenceSource(full) !== referenceSource(selection)
	) {
		return;
	}
	const faces = pin.faces.filter(
		(face) =>
			(!styles ||
				styles.some((style) => style === (face.variantStyle ?? face.style))) &&
			(!fixed || !weights || weights.includes(Number(face.weight))) &&
			(!subsets || subsets.includes(face.subset)),
	);
	if (!faces.length) {
		return;
	}
	const hashes = Object.fromEntries(
		faces.flatMap((face) =>
			face.sources.map(({ filename }) => [filename, pin.hashes[filename]]),
		),
	);
	return { ...pin, faces, hashes };
}

// A filtered request may also be satisfied by a previous full build. A
// locally compiled file can have a different name: index the bytes, not
// their names or face metadata, and look up only catalog-pinned digests.
async function compiledFiles(cache: string, key: string, pin: Prepared) {
	const files = new Map<string, Uint8Array>();
	const needed = new Set(Object.values(pin.hashes));
	for (const candidate of new Set([key, pin.key])) {
		const build = await cachedBuild(cache, candidate);
		if (!build) {
			continue;
		}
		// A single slice needn't decode or retain the rest of a large family.
		for (const name in build.files) {
			if (!Object.hasOwn(build.files, name)) {
				continue;
			}
			const bytes = Buffer.from(build.files[name], 'base64');
			const hash = digest(bytes);
			if (!needed.delete(hash)) {
				continue;
			}
			files.set(hash, bytes);
			if (!needed.size) {
				return files;
			}
		}
	}
	return files;
}

async function preparedFiles(
	cache: string,
	offline: boolean,
	pin: Prepared,
	project: string,
	key: string,
) {
	const require = createRequire(join(project, 'package.json'));
	let compiled: Promise<Map<string, Uint8Array>> | undefined;
	async function local(name: string, hash: string) {
		compiled ??= compiledFiles(cache, key, pin);
		const bytes = (await compiled).get(hash);
		if (bytes) {
			return { bytes, origin: 'build cache' };
		}
		let path: string;
		try {
			path = require.resolve(`${pin.packageName}/files/${name}`);
		} catch (error) {
			const code = errorCode(error);
			if (
				code === 'MODULE_NOT_FOUND' ||
				code === 'ERR_PACKAGE_PATH_NOT_EXPORTED'
			) {
				return;
			}
			throw error;
		}
		// Version and publishHash alone don't prove a file matches the plan.
		const installed = await readVerified(path, hash);
		if (installed) {
			return { bytes: installed, origin: 'installed package' };
		}
		return undefined;
	}
	const files = new Map<string, Uint8Array>();
	const origins = new Set<string>();
	let missing = false;
	await forEachConcurrent(Object.entries(pin.hashes), async ([name, hash]) => {
		// Skip further downloads on a miss, but let in-flight integrity errors surface.
		if (missing) {
			return;
		}
		const file = await fontFile(cache, hash, offline, {
			url: `${pin.base}/files/${name}`,
			local: () => local(name, hash),
		});
		if (file) {
			files.set(name, file.bytes);
			origins.add(file.origin);
		} else {
			missing = true;
		}
	});
	if (!missing) {
		return {
			faces: pin.faces,
			metrics: pin.metrics,
			files,
			origin: [...origins].sort().join(' + '),
		};
	}
	return undefined;
}

async function compile(
	selection: Selection,
	cache: string,
	offline: boolean,
): Promise<Output> {
	const sources = new Map<string, Uint8Array>();
	const origins = new Set<string>();
	await forEachConcurrent(
		[...new Set(selection.targets.map((t) => t.source))],
		async (hash) => {
			const file = await fontFile(cache, hash, offline);
			if (file) {
				sources.set(hash, file.bytes);
				origins.add(file.origin);
			}
		},
	);
	const { compileFaces, withFontContext, UnicodeSet } = await import(
		'@fontsource-utils/core'
	);
	const characters =
		typeof selection.characters === 'string'
			? [{ subset: 'custom', codepoints: new UnicodeSet(selection.characters) }]
			: (selection.coverage ?? selection.characters).map(
					({ unicodeRange, ...rest }) => ({
						...rest,
						codepoints: parse(unicodeRange),
					}),
				);
	const included =
		selection.coverage && typeof selection.characters !== 'string'
			? new Set(selection.characters.map((c) => c.subset))
			: undefined;
	const result = await withFontContext((ctx) =>
		compileFaces(ctx, {
			...selection,
			characters: selection.standardLatin
				? (source) => {
						const adjusted = latinCoverage(characters, source);
						return included
							? adjusted.filter((c) => included.has(c.subset))
							: adjusted;
					}
				: characters,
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
		origin: `compiled (${[...origins].sort().join(' + ')})`,
		metrics: await measure(join(cache, 'sources', referenceSource(selection))),
	};
}

// The checksummed cache is local, like the build inputs. Reject stale shapes.
const cachedSchema = z.object({
	key: z.string(),
	faces: z.array(
		z.custom<FontFace>(
			(face) =>
				!!face &&
				typeof face === 'object' &&
				'sources' in face &&
				Array.isArray(face.sources),
		),
	),
	files: z.record(z.string(), z.string()),
	metrics: z.custom<Metrics>(
		(value) =>
			value === null ||
			(typeof value === 'object' && value !== null && 'unitsPerEm' in value),
	),
});

// Check the requested selection as well as the bytes. A CI restore can
// put a complete, checksummed build under the wrong filename.
async function cachedBuild(cache: string, key: string) {
	const stored = await read(join(cache, 'builds', key));
	if (!stored) {
		return;
	}
	const data = stored.subarray(64);
	if (digest(data) !== stored.toString('utf8', 0, 64)) {
		return;
	}
	const cached = cachedSchema.safeParse(JSON.parse(data.toString()));
	return cached.success && cached.data.key === key ? cached.data : undefined;
}

export function createCompiler(
	{ offline = false, fallback = true }: Options,
	cache: string,
) {
	const building = inFlight<Output>();
	return (
		plan: Plan,
		usage: Usage,
		overrides: FamilyOptions,
		project: string,
	) => {
		const selection = select(plan, usage, overrides);
		const key = buildKey(selection);
		return building(key, async () => {
			const pin = matchingPin(plan, selection, key, usage, overrides);
			const prepared =
				pin && (await preparedFiles(cache, offline, pin, project, key));
			if (prepared) {
				return prepared;
			}
			// A published pin overrides unverified compiler-cache metadata.
			const build = pin ? undefined : await cachedBuild(cache, key);
			const files = build?.files ?? {};
			let result: Output;
			if (build) {
				result = decodeBuild(build);
				if (result.metrics) {
					return result;
				}
				// A local fallback can retry against a verified cached source, but
				// only explicitly requested normalization warrants a new download.
				const source = referenceSource(selection);
				const original = join(cache, 'sources', source);
				if (overrides.metrics === 'normalize') {
					const file = await fontFile(cache, source, offline);
					if (file) {
						result.origin += ` + ${file.origin} (metrics)`;
					}
				} else if (!fallback || !(await readVerified(original, source))) {
					return result;
				}
				result.metrics = await measure(original);
				if (!result.metrics) {
					return result;
				}
			} else {
				result = await compile(selection, cache, offline);
				for (const [name, bytes] of result.files) {
					files[name] = Buffer.from(bytes).toString('base64');
				}
			}
			return persist(cache, key, files, result, offline);
		});
	};
}

function decodeBuild(build: CachedBuild): Output {
	const files = new Map<string, Uint8Array>();
	for (const [name, content] of Object.entries(build.files)) {
		files.set(name, Buffer.from(content, 'base64'));
	}
	return {
		faces: build.faces,
		files,
		metrics: build.metrics,
		origin: 'build cache',
	};
}

async function persist(
	cache: string,
	key: string,
	files: CachedBuild['files'],
	result: Output,
	offline: boolean,
) {
	const { faces, metrics } = result;
	const data = JSON.stringify({
		key,
		faces,
		files,
		metrics,
	} satisfies CachedBuild);
	if (
		!(await saveCache(join(cache, 'builds', key), digest(data) + data, offline))
	) {
		result.origin += ' (cache read-only)';
	}
	return result;
}
