import { dirname, join, relative, resolve, sep } from 'node:path';

import type { PluginCreator } from 'postcss';

import { save } from './cache.ts';
import { collect } from './discover.ts';
import type { Options } from './options.ts';
import { createTransform, defaultCache } from './transform.ts';

export interface PostCSSOptions extends Options {
	/** Directory relative to the output CSS, or an absolute path. */
	outputDir?: string;
	/** Optional public prefix, for example /static/fonts/. */
	publicPath?: string;
}

const fontsource: PluginCreator<PostCSSOptions> = (options = {}) => {
	const transform = createTransform(
		options,
		resolve(options.cacheDir ?? defaultCache(process.cwd())),
		'document',
	);
	return {
		postcssPlugin: 'fontsource',
		async OnceExit(root, { result }) {
			const { from, to } = result.opts;
			const base = dirname(resolve(to ?? from ?? 'index.css'));
			const dir = resolve(base, options.outputDir ?? 'fonts');
			const { css } = await transform.render(
				[collect(root)],
				async ({ name, bytes }) => {
					if (!to && !options.outputDir) {
						throw new Error(
							'PostCSS needs an output CSS path (to) or outputDir to emit fonts',
						);
					}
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
