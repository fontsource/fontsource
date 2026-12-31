import {
	mkdir,
	mkdtemp,
	mkdtempDisposable,
	readFile,
	writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { sha256 } from '@fontsource-utils/formats/content';
import { localArtifactBuilder } from '@fontsource-utils/registry/artifacts';
import { forEachConcurrent } from '@fontsource-utils/registry/concurrency';
import { repositoryRoot } from '@fontsource-utils/registry/data';
import { type Browser, chromium, firefox, webkit } from 'playwright';

import { render } from './browser.ts';
import { type Bundle, bundle } from './build.ts';
import { prepareInputs } from './inputs.ts';
import { type Result, report } from './report.ts';
import type { Specimen } from './specimens.ts';

async function capture(browser: Browser, output: Bundle, out: string) {
	const name = browser.browserType().name();
	const { image, ...metrics } = await render(browser, output);
	await writeFile(join(out, `${output.id}-${name}.png`), image);
	return { browser: name, ...metrics };
}

export async function run(
	selected: Specimen[],
	offline: boolean,
	baseline?: string,
) {
	await using inputs = await mkdtempDisposable(join(tmpdir(), 'font-inputs-'));
	await prepareInputs(selected, inputs.path, offline);
	const builder = await localArtifactBuilder(inputs.path);
	const cache = join(repositoryRoot, 'node_modules/.cache/fontsource-verify');
	await mkdir(cache, { recursive: true });
	const out = await mkdtemp(join(cache, 'run-'));
	await using chrome = await chromium.launch();
	await using gecko = await firefox.launch();
	await using webKit = await webkit.launch();
	const browsers = [chrome, gecko, webKit];
	const probe = {
		platform: `${process.platform}-${process.arch}`,
		browsers: browsers.map((b) => b.version()),
		revision: sha256(await readFile(new URL('./browser.ts', import.meta.url))),
	};
	const results: Result[] = [];
	const files: Record<string, Bundle['hashes']> = {};
	await forEachConcurrent(
		selected,
		async (specimen) => {
			const { id, text, group } = specimen;
			const context = {
				id,
				probe: { ...probe, text, group, variable: !!specimen.variable },
			};
			let output: Bundle;
			try {
				output = await bundle(specimen, builder);
			} catch (error) {
				if (
					error instanceof Error &&
					'syscall' in error &&
					String(error.syscall).startsWith('spawn')
				) {
					throw error;
				}
				results.push({ ...context, problems: [String(error)], renders: [] });
				return;
			}

			files[id] = output.hashes;
			const renders = await Promise.all(
				browsers.map((b) => capture(b, output, out)),
			);
			results.push({ ...context, problems: output.diagnostics, renders });
		},
		2,
	);

	return report(out, results, files, baseline);
}
