import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { NodePackageImporter } from 'sass';
import { build } from 'vite';

// Keep filenames readable and exercise real URLs even for tiny test fonts.
export async function buildConsumer(root: string, entry: string) {
	const input = join(root, 'app.js');
	await writeFile(input, entry);
	await build({
		root,
		configFile: false,
		logLevel: 'silent',
		css: {
			preprocessorOptions: {
				scss: { importers: [new NodePackageImporter(root)] },
			},
		},
		build: {
			assetsInlineLimit: 0,
			rolldownOptions: {
				input,
				output: { assetFileNames: 'assets/[name][extname]' },
			},
		},
	});
	const dist = join(root, 'dist/assets');
	return { dist, css: await readFile(join(dist, 'app.css'), 'utf8') };
}
