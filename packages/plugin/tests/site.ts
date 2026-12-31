import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { writeFixture } from '@fontsource-utils/testing/files';
import { build, createServer, type InlineConfig, preview } from 'vite';
import { expect, onTestFinished } from 'vitest';

import fontsource from '../src/vite.ts';
import { project } from './fixtures.ts';

export async function site(files: Record<string, string>) {
	const { root, cacheDir } = await project();
	for (const [name, content] of Object.entries(files)) {
		await writeFixture(root, name, content);
	}
	const dist = join(root, 'dist');
	const config = {
		root,
		configFile: false,
		envDir: false,
		logLevel: 'silent',
	} as const;
	return {
		root,
		cacheDir,
		dist,
		inputs: (...paths: string[]) => paths.map((file) => join(root, file)),
		read: (file: string) => readFile(join(dist, file), 'utf8'),
		checkFont: (file: string, font: string) =>
			checkFont(join(dist, file), font),
		build: (options?: InlineConfig) =>
			build({ ...config, base: './', ...options }),
		preview: async () => {
			const backend = await preview({
				...config,
				preview: { host: '127.0.0.1', port: 0 },
			});
			onTestFinished(() => backend.close());
			return new URL(backend.resolvedUrls?.local[0] ?? '');
		},
		async server() {
			let updated = Promise.withResolvers<void>();
			const server = await createServer({
				...config,
				base: '/dev/',
				build: { assetsDir: 'web fonts (local) 100%20' },
				server: {
					host: '127.0.0.1',
					port: 0,
					watch: null,
					ws: false,
				},
				optimizeDeps: { noDiscovery: true },
				plugins: [
					fontsource(),
					{
						name: 'test:after-update',
						applyToEnvironment: (env) => env.config.consumer === 'client',
						hotUpdate: () => updated.resolve(),
					},
				],
			});
			onTestFinished(() => server.close());
			await server.listen();
			return {
				server,
				url: new URL(server.resolvedUrls?.local[0] ?? ''),
				async update(file: string, css: string) {
					// Deliver the change deterministically, without a filesystem watcher.
					await writeFixture(root, file, css);
					server.watcher.emit('change', `${server.config.root}/${file}`);
					await updated.promise;
					updated = Promise.withResolvers<void>();
				},
			};
		},
	};
}

async function checkFont(path: string, font: string) {
	const css = await readFile(path, 'utf8');
	const urls = [...css.matchAll(/url\(["']?([^"')]+\.woff2)/g)];
	expect(urls).toHaveLength(1);
	const url = urls[0][1];
	const resolved = new URL(url, pathToFileURL(path));
	expect(resolved.pathname).toContain(`/assets/fontsource/${font}-`);
	const bytes = await readFile(resolved);
	expect(bytes.toString('ascii', 0, 4)).toBe('wOF2');
	return css;
}
