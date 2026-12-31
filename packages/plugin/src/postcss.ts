import { lstat, readFile } from 'node:fs/promises';
import { dirname, join, parse, relative, resolve, sep } from 'node:path';

import type { Plugin } from 'postcss';

import { errorCode, save } from './cache.ts';
import { collect, type Use } from './discover.ts';
import { type Options, resolveOptions } from './options.ts';
import { createTransform, cssUrl, defaultCache } from './transform.ts';

export interface PostCSSOptions<Name extends string = string>
	extends Options<'postcss', Name> {
	/** Relative to the output CSS (working directory for streams), or absolute. */
	outputDir?: string;
	/** Optional public prefix, for example /static/fonts/. */
	publicPath?: string;
}

// PostCSS may rebuild the same directory on every watch event. Avoid
// retriggering watchers for intact output. Never trust a name or size alone.
async function saveAsset(path: string, bytes: Uint8Array) {
	try {
		const file = await lstat(path);
		if (
			file.isFile() &&
			file.size === bytes.byteLength &&
			(await readFile(path)).equals(bytes)
		) {
			return;
		}
	} catch (error) {
		const code = errorCode(error);
		if (code !== 'ENOENT' && code !== 'EACCES') {
			throw error;
		}
	}
	await save(path, bytes);
}

function insertFallback(_family: string, stack: string, uses: Use[]) {
	for (const { decl, end } of uses) {
		decl.value = `${decl.value.slice(0, end)}, ${stack}${decl.value.slice(end)}`;
	}
	return '';
}

function fontsource<Name extends string>(
	options: PostCSSOptions<Name> = {},
): Plugin {
	const transform = createTransform(
		resolveOptions(options, 'postcss'),
		resolve(options.cacheDir ?? defaultCache),
		insertFallback,
	);
	return {
		postcssPlugin: 'fontsource',
		async OnceExit(root, { result }) {
			// A pipe has no output filename. Resolve its relative paths from the
			// runner's working directory, never from a synthetic input like "stdin".
			const { from, to } = result.opts;
			const base = to ? dirname(resolve(to)) : process.cwd();
			const dir = resolve(base, options.outputDir ?? 'fonts');
			// Different drives or UNC shares have no relative browser URL.
			if (
				options.publicPath === undefined &&
				parse(base).root.toLowerCase() !== parse(dir).root.toLowerCase()
			) {
				throw new Error(
					'Fontsource: set publicPath when outputDir is on another drive or network share.',
				);
			}
			const path = relative(base, dir);
			const prefix =
				options.publicPath?.replace(/\/?$/, '/') ??
				(path && `${path.split(sep).map(encodeURIComponent).join('/')}/`);
			const { css } = await transform.render(
				transform.scan([collect(root)], (message, node) =>
					result.warn(message, { node }),
				),
				async ({ name, bytes }) => {
					await saveAsset(join(dir, name), bytes);
					return cssUrl(prefix + name);
				},
				options.report
					? (message) => process.stderr.write(`${message}\n`)
					: undefined,
				from ? dirname(resolve(from)) : process.cwd(),
			);
			if (css) {
				root.append(css);
			}
		},
	};
}
fontsource.postcss = true as const;
export default fontsource;
