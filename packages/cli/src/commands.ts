import { parseArgs } from 'node:util';

import {
	downloadPackages,
	registryUrl,
} from '@fontsource-utils/packager/download';
import { loadArtifactCatalog } from '@fontsource-utils/registry/catalog';
import { IdSchema } from '@fontsource-utils/registry/views';
import { z } from 'zod';

import { version } from '../package.json';

const usage = `Usage:
  fontsource build (<id>... | --all) [--out <directory>] [--without-fonts]
  fontsource inspect <font-file>
  fontsource verify <source-directory>

Build downloads verified CSS and WOFF2 into a new directory (default: dist).
--all selects the eligible catalog. --without-fonts generates review files
from manifests with the installed renderer (default: review).
Inspect reads one local font. Verify checks a local sources/<id> submission.`;

export async function cli(...args: string[]) {
	const { values, positionals } = parseArgs({
		args,
		allowPositionals: true,
		options: {
			help: { type: 'boolean', short: 'h' },
			version: { type: 'boolean', short: 'v' },
			all: { type: 'boolean' },
			out: { type: 'string' },
			'without-fonts': { type: 'boolean' },
		},
	});
	if (!args.length || values.help) {
		return usage;
	}
	if (values.version) {
		return version;
	}
	const [command, ...requested] = positionals;
	if (!command) {
		throw new Error(usage);
	}
	if (command === 'inspect' || command === 'verify') {
		if (
			requested.length !== 1 ||
			!requested[0] ||
			values.all ||
			values.out !== undefined ||
			values['without-fonts']
		) {
			throw new Error(usage);
		}
		const sources = await import('./sources');
		return sources[command](requested[0]);
	}
	if (command !== 'build') {
		throw new Error(`Unknown command: ${command}. See fontsource --help`);
	}
	if (!!requested.length === !!values.all) {
		throw new Error('Specify family IDs or --all');
	}
	const ids = values.all
		? (await loadArtifactCatalog(registryUrl)).eligible
		: z.array(IdSchema).parse([...new Set(requested)]);
	if (!ids.length) {
		throw new Error('Empty selection');
	}
	const textOnly = values['without-fonts'] ?? false;
	const out = values.out ?? (textOnly ? 'review' : 'dist');
	await downloadPackages(ids, { out, textOnly });
	return { families: ids.length, directory: out };
}
