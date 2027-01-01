import { type FontFace, generateCSS } from '@fontsource-utils/core/css';

import { digest } from './cache.ts';
import { createCompiler } from './compile.ts';
import {
	discover,
	type Sheet,
	type Usage,
	type Use,
	type Warn,
} from './discover.ts';
import { applyMetrics, fallbackFor, normalize } from './metrics.ts';
import type { resolveOptions } from './options.ts';

export interface Asset {
	name: string;
	bytes: Uint8Array;
}
// Return the CSS-safe argument to url(), including quotes for deferred Vite references.
type Emit = (asset: Asset) => Promise<string> | string;

// Core writes unquoted url() values. Preserve URL prefixes and existing escapes.
export function cssUrl(url: string) {
	return url.replace(
		/[\t\n\f\r "'()\\]/g,
		(c) => `%${c.charCodeAt(0).toString(16).padStart(2, '0')}`,
	);
}

function critical(faces: FontFace[]) {
	const normal = faces.filter((f) => f.style === 'normal' && !f.sliceIndex);
	return (
		normal.find(
			(f) =>
				(f.subset === 'latin' || f.subset === 'custom') &&
				(f.weight === 400 || f.isVariable),
		) ?? (normal.length === 1 ? normal[0] : undefined)
	);
}

export function createTransform(
	{ options, overrides, included }: ReturnType<typeof resolveOptions>,
	cache: string,
	applyFallback: (family: string, stack: string, uses: Use[]) => string,
) {
	const compile = createCompiler(options, cache);
	function faceCSS(
		family: string,
		faces: FontFace[],
		urls: Map<string, string>,
	) {
		return generateCSS(
			family,
			faces.map((face) => ({ ...face, isVariable: false })),
			{
				display: options.display,
				resolver: ({ source }) => {
					const url = urls.get(source.filename);
					if (!url) {
						throw new Error('Missing compiled font asset');
					}
					return url;
				},
			},
		);
	}
	function scan(sheets: Iterable<Sheet>, warn: Warn) {
		return discover(sheets, overrides, included, warn);
	}
	async function render(
		usage: Usage,
		emit: Emit,
		report?: (message: string) => void,
		project = process.cwd(),
	) {
		const rows: string[] = [];
		const assets = new Map<string, string>();
		const candidates = new Map<string, string>();
		let total = 0;
		let count = 0;
		// One physical file may back several CSS names or HTML entries.
		async function publish(
			id: string,
			bytes: Uint8Array,
			format: 'woff2' | 'txt',
		) {
			const name = `${id}-${digest(bytes).slice(0, 16)}.${format}`;
			let url = assets.get(name);
			if (url === undefined) {
				url = await emit({ name, bytes });
				assets.set(name, url);
				if (format === 'woff2') {
					count++;
					total += bytes.byteLength;
				}
			}
			return { name, url };
		}
		const byFamily = new Map<string, string>();
		for (const family of usage.families) {
			try {
				await renderFamily(family);
			} catch (error) {
				const message = `Fontsource: ${family.plan.family}: ${error instanceof Error ? error.message : String(error)}`;
				throw (
					family.uses[0]?.decl.error(message) ??
					new Error(message, { cause: error })
				);
			}
		}
		async function renderFamily({
			name,
			plan,
			config,
			uses,
		}: (typeof usage.families)[number]) {
			const result = await compile(plan, usage, config, project);
			const normalized =
				config.metrics === 'normalize' ? normalize(result.metrics) : undefined;
			const fallback =
				options.fallback === false || !uses.length
					? undefined
					: await fallbackFor(plan, normalized ?? result.metrics, result.faces);
			const preload = config.preload ? critical(result.faces) : undefined;
			const urls = new Map<string, string>();
			const before = total;
			for (const [filename, bytes] of result.files) {
				const asset = await publish(plan.id, bytes, 'woff2');
				urls.set(filename, asset.url);
				if (preload?.sources[0].filename === filename) {
					candidates.set(name, asset.name);
				}
			}
			await publish(plan.id, Buffer.from(plan.license), 'txt');
			// Keep the family as authored. The Variable suffix is an npm
			// convention, not a requirement for variable fonts in CSS.
			const family =
				name === plan.family.toLowerCase()
					? plan.family
					: `${plan.family} Variable`;
			if (report) {
				const weights = new Set(
					result.faces.map((f) => String(f.weight).replace(' ', '–')),
				);
				rows.push(
					`  ${family} · ${[...weights].join(', ')} · ${((total - before) / 1000).toFixed(1)} kB${fallback ? ' · adjusted fallback' : ''} · ${result.origin}`,
				);
			}
			const primary = faceCSS(family, result.faces, urls);
			let css = `${normalized ? applyMetrics(primary, normalized) : primary}\n`;
			if (fallback) {
				css += `${fallback}\n`;
				css += applyFallback(family, `"${plan.id} fallback"`, uses);
			}
			byFamily.set(name, css);
		}
		if (report && !rows.length) {
			report(
				'Fontsource: no fonts emitted. Use include for runtime-only families. Existing @font-face rules and opt-outs take precedence.',
			);
		} else if (report) {
			report(
				`Fontsource: ${count} WOFF2 ${count === 1 ? 'file' : 'files'} · ${(total / 1000).toFixed(1)} kB emitted (not browser downloads)\n${rows.join('\n')}\n  Cache: ${options.cacheDir ?? defaultCache}${options.offline ? ' (offline)' : ''}`,
			);
		}
		return {
			css: [...byFamily.values()].join(''),
			byFamily,
			candidates,
			definitions: usage.definitions,
		};
	}
	return { scan, render };
}

export const defaultCache = 'node_modules/.cache/fontsource';
