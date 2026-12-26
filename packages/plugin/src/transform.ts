import { join } from 'node:path';

import { type FontFace, generateCSS } from '@fontsource-utils/core/css';

import { digest } from './cache.ts';
import { createCompiler } from './compile.ts';
import { discover, type Sheet, type Use, type Warn } from './discover.ts';
import { applyMetrics, fallbackFor, normalize } from './metrics.ts';
import { familyOverrides, type Options } from './options.ts';

export interface Asset {
	name: string;
	bytes: Uint8Array;
}
type Emit = (asset: Asset) => Promise<string> | string;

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
	options: Options,
	cache: string,
	applyFallback: (family: string, stack: string, uses: Use[]) => string,
) {
	const compile = createCompiler(options, cache);
	const overrides = familyOverrides(options);
	const included = new Set<string>();
	for (const [name, config] of overrides) {
		if (config !== false && config.include) {
			included.add(name);
		}
	}
	async function render(
		sheets: Iterable<Sheet>,
		emit: Emit,
		warn: Warn,
		report?: (message: string) => void,
	) {
		const usage = discover(sheets, overrides, included, warn);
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
		let css = '';
		for (const { name, plan, config, uses } of usage.families) {
			const variable = name.endsWith(' variable');
			try {
				const result = await compile(plan, usage, config);
				const normalized =
					config.metrics === 'normalize'
						? normalize(result.metrics)
						: undefined;
				const fallback =
					options.fallback === false || !uses.length
						? undefined
						: await fallbackFor(
								plan,
								normalized ?? result.metrics,
								result.faces,
							);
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
				const family = plan.family + (variable ? ' Variable' : '');
				if (report) {
					const weights = new Set(
						result.faces.map((f) => String(f.weight).replace(' ', '–')),
					);
					rows.push(
						`  ${family} · ${[...weights].join(', ')} · ${((total - before) / 1000).toFixed(1)} kB${fallback ? ' · adjusted fallback' : ''}`,
					);
				}
				const primary = generateCSS(
					family,
					result.faces.map((face) => ({ ...face, isVariable: false })),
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
				css += `${normalized ? applyMetrics(primary, normalized) : primary}\n`;
				if (fallback) {
					css += `${fallback}\n`;
					css += applyFallback(family, `"${plan.id} fallback"`, uses);
				}
			} catch (error) {
				const message = `Fontsource: ${plan.family}: ${error instanceof Error ? error.message : String(error)}`;
				throw (
					uses[0]?.decl.error(message) ?? new Error(message, { cause: error })
				);
			}
		}
		if (report && rows.length) {
			report(
				`Fontsource: ${count} WOFF2 ${count === 1 ? 'file' : 'files'} · ${(total / 1000).toFixed(1)} kB emitted (not browser downloads)\n${rows.join('\n')}`,
			);
		}
		return { css, candidates };
	}
	return { render, overrides, included };
}

export const defaultCache = (root: string) =>
	join(root, 'node_modules', '.cache', 'fontsource');
