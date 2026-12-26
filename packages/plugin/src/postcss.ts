import { dirname, join, relative, resolve, sep } from 'node:path';

import type { PluginCreator } from 'postcss';

import { save } from './cache.ts';
import { collect, type Use } from './discover.ts';
import type { Options } from './options.ts';
import { createTransform, defaultCache } from './transform.ts';

export interface PostCSSOptions extends Options {
	/** Relative to the output CSS (working directory for streams), or absolute. */
	outputDir?: string;
	/** Optional public prefix, for example /static/fonts/. */
	publicPath?: string;
}

function insertFallback(_family: string, stack: string, uses: Use[]) {
	for (const { decl, end } of uses) {
		decl.value = `${decl.value.slice(0, end)}, ${stack}${decl.value.slice(end)}`;
	}
	return '';
}

const fontsource: PluginCreator<PostCSSOptions> = (options = {}) => {
	const transform = createTransform(
		options,
		resolve(options.cacheDir ?? defaultCache(process.cwd())),
		insertFallback,
	);
	return {
		postcssPlugin: 'fontsource',
		async OnceExit(root, { result }) {
			// A pipe has no output filename. Resolve its relative paths from the
			// runner's working directory, never from a synthetic input like "stdin".
			const { to } = result.opts;
			const base = to ? dirname(resolve(to)) : process.cwd();
			const dir = resolve(base, options.outputDir ?? 'fonts');
			const { css } = await transform.render(
				[collect(root)],
				async ({ name, bytes }) => {
					const path = join(dir, name);
					await save(path, bytes);
					const url =
						options.publicPath !== undefined
							? options.publicPath.replace(/\/?$/, '/') + name
							: relative(base, path)
									.split(sep)
									.map(encodeURIComponent)
									.join('/');
					return url.replace(
						/[\s"'()\\]/g,
						(c) => `%${c.charCodeAt(0).toString(16)}`,
					);
				},
				(message, node) => result.warn(message, { node }),
				options.report
					? (message) => process.stderr.write(`${message}\n`)
					: undefined,
			);
			if (css) {
				root.append(css);
			}
		},
	};
};
fontsource.postcss = true;
export default fontsource;
