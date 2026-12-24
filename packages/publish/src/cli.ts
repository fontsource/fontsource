import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { stage } from '@fontsource-utils/packager/storage';

import { publishApproved } from './publish.ts';
import { prepareRelease } from './release.ts';
import { verifyRelease } from './tarball.ts';

const usage = `pnpm fonts:publish --dry-run --font-files DIR [--out release] [--fonts id,id] [--expect-revision SHA | --packages DIR --offline] [--cache DIR]
pnpm fonts:publish --dry-run --from DIR [--offline] [--out TEXT_DIR]
pnpm fonts:publish --from DIR --approve-selection SHA256 --approve-release SHA256`;

export async function publish(args: string[]) {
	const { values } = parseArgs({
		args,
		options: {
			help: { type: 'boolean', short: 'h' },
			'dry-run': { type: 'boolean' },
			'font-files': { type: 'string' },
			out: { type: 'string' },
			fonts: { type: 'string' },
			'expect-revision': { type: 'string' },
			packages: { type: 'string' },
			cache: { type: 'string' },
			offline: { type: 'boolean' },
			from: { type: 'string' },
			'approve-release': { type: 'string' },
			'approve-selection': { type: 'string' },
		},
	});
	if (values.help) {
		console.log(usage);
		return;
	}
	const {
		'dry-run': dryRun,
		'font-files': fontFiles,
		'expect-revision': expectedRevision,
		from,
		out,
		fonts,
		packages,
		cache,
		offline,
		'approve-release': approveRelease,
		'approve-selection': approveSelection,
	} = values;
	if (expectedRevision !== undefined && (from || packages)) {
		throw new Error('--expect-revision requires a registry dry run');
	}
	if (!from) {
		if (!dryRun || !fontFiles || approveRelease || approveSelection) {
			throw new Error(usage);
		}
		const { changed } = await prepareRelease(fonts ? fonts.split(',') : [], {
			fontFiles,
			out: out ?? 'release',
			expectedRevision,
			packages,
			offline,
			cache,
		});
		console.log(`${changed.length} packages ready in ${out ?? 'release'}`);
		return;
	}
	if (fontFiles || packages || fonts !== undefined || cache) {
		throw new Error('Do not combine --from with build options');
	}
	const root = resolve(from);
	if (dryRun) {
		if (approveRelease || approveSelection) {
			throw new Error(usage);
		}
		const release = out
			? await stage(out, (text) => verifyRelease(root, undefined, text))
			: await verifyRelease(root);
		console.log(
			`Verified ${release.changed.length} packages offline. Release SHA-256: ${release.releaseDigest}`,
		);
		return;
	}
	if (offline || out || !approveRelease || !approveSelection) {
		throw new Error(usage);
	}
	await publishApproved(root, {
		approveRelease,
		approveSelection,
	});
}

if (import.meta.main) {
	await publish(process.argv.slice(2));
}
