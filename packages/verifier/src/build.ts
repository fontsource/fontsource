import assert from 'node:assert/strict';
import {
	mkdir,
	mkdtempDisposable,
	readdir,
	readFile,
	rename,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { withFontContext } from '@fontsource-utils/core';
import { inspectFont } from '@fontsource-utils/core/inspection';
import { sha256 } from '@fontsource-utils/formats/content';
import { describePackage } from '@fontsource-utils/formats/package-metadata';
import { packageName } from '@fontsource-utils/formats/package-name';
import { preparedArtifactPrefix } from '@fontsource-utils/formats/prepared-artifacts';
import { packageText, writeAssets } from '@fontsource-utils/packager';
import type { localArtifactBuilder } from '@fontsource-utils/registry/artifacts';
import { forEachConcurrent } from '@fontsource-utils/registry/concurrency';
import { inspectFont as sanitize } from '@fontsource-utils/sanitizer';
// biome-ignore lint/plugin/no-test-imports: the verifier builds the same offline consumer as the package tests.
import { buildConsumer } from '@fontsource-utils/testing/consumer';

import type { Specimen } from './specimens.ts';

// Keep recoverable OTS warnings out of the agent summary. A missing binary
// or process failure with no diagnostic is a setup error, not a font failure.
async function fontError(bytes: Uint8Array) {
	try {
		const { errors } = await sanitize(bytes);
		return errors.join('; ');
	} catch (error) {
		if (error instanceof Error && 'stderr' in error && error.stderr) {
			return String(error.stderr).split('\n')[0];
		}
		throw error;
	}
}

export type Bundle = Awaited<ReturnType<typeof bundle>>;

export async function bundle(
	specimen: Specimen,
	builder: Awaited<ReturnType<typeof localArtifactBuilder>>,
) {
	const { id, variable = false } = specimen;
	await using app = await mkdtempDisposable(join(tmpdir(), 'fontsource-app-'));
	const [artifact] = await builder.build(id, app.path);
	const { manifest, kind, metadata: family } = artifact;
	assert.equal(kind, variable ? 'variable' : 'static');
	const original = await builder.readOriginal(artifact);
	const name = packageName(id, kind);
	const pkg = join(app.path, 'node_modules', name);
	// Use the CSS and font bytes the registry actually emitted, not a second render.
	await mkdir(dirname(pkg), { recursive: true });
	await rename(
		join(app.path, preparedArtifactPrefix(id, kind, artifact.artifact)),
		pkg,
	);
	await writeAssets(
		pkg,
		packageText({
			displayName: family.displayName,
			metadata: describePackage(family, manifest),
			manifest,
			license: family.license.id,
		}),
	);
	const { dist, css } = await buildConsumer(app.path, `import '${name}';`);
	const assets = new Map<string, Buffer>();
	const hashes: Record<string, string> = { 'app.css': sha256(css) };
	// A short specimen can't request every slice. Check even the unrendered assets.
	const diagnostics: string[] = [];
	const expected = new Map(
		artifact.files.map(({ path, sha256 }) => [path, sha256]),
	);
	const emitted = (await readdir(dist)).filter((file) =>
		file.endsWith('.woff2'),
	);
	await forEachConcurrent(
		emitted,
		async (file) => {
			const bytes = await readFile(join(dist, file));
			assets.set(file, bytes);
			hashes[file] = sha256(bytes);
			assert.equal(
				hashes[file],
				expected.get(`files/${file}`),
				`Vite changed ${file}`,
			);
			const error = await fontError(bytes);
			if (error) {
				diagnostics.push(`${file}: ${error}`);
			}
		},
		3,
	);
	// A browser can render one source even when the other is broken.
	if (specimen.group === 'color') {
		await checkColor(specimen, assets, css);
	}
	return {
		...specimen,
		assets,
		css,
		hashes,
		diagnostics,
		original,
		family: family.family + (variable ? ' Variable' : ''),
	};
}

async function checkColor(
	{ id, variable }: Specimen,
	assets: Map<string, Buffer>,
	css: string,
) {
	const subset = id === 'noto-color-emoji' ? 'emoji' : 'latin';
	const base = `${id}-${subset}-${variable ? 'wght' : 400}-normal`;
	await withFontContext(async (ctx) => {
		const alternative = id === 'foldit' ? 'mono' : 'svg';
		const read = async (suffix: string) => {
			const file = `${base}${suffix}.woff2`;
			const bytes = assets.get(file);
			assert(bytes && css.includes(file), `Missing ${file}`);
			return inspectFont(ctx, bytes);
		};
		const primary = await read('');
		const fallback = await read(`-${alternative}`);
		assert(
			primary.tables.includes('COLR') && primary.tables.includes('CPAL'),
			'Missing color or palette',
		);
		assert(
			fallback.coverage.equals(primary.coverage),
			'Alternative coverage differs',
		);
		if (alternative === 'svg') {
			assert(fallback.tables.includes('SVG '), 'Missing SVG artwork');
		}
		if (id === 'bungee-spice') {
			assert(fallback.tables.includes('CPAL'), 'Missing SVG palette');
		}
	});
}
