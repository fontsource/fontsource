import type { ReleaseOptions } from '@fontsource-utils/publish/review';
import { Option } from 'commander';

type PrepareOptions = Omit<ReleaseOptions, 'expectedRevision'> & {
	fonts?: string;
	expectRevision?: string;
};

import { run } from './run.ts';

await run('packages', (packages) => {
	packages.description('Prepare and verify package reviews without publishing');

	packages
		.command('prepare')
		.description(
			'Prepare a sealed dry run from a registry snapshot or local packages',
		)
		.requiredOption('--font-files <directory>', 'font-files checkout')
		.option('--out <directory>', 'sealed release directory', 'release')
		.addOption(
			new Option('--channel <channel>', 'version channel')
				.choices(['rc', 'stable'])
				.default('rc'),
		)
		.option('--fonts <ids>', 'comma-separated family IDs')
		.addOption(
			new Option(
				'--expect-revision <sha>',
				'require the selected snapshot',
			).conflicts('packages'),
		)
		.option('--packages <directory>', 'local package tree')
		.option('--offline', 'use only local packages and baseline metadata')
		.option('--cache <directory>', 'verified object cache')
		.action(async ({ fonts, expectRevision, ...options }: PrepareOptions) => {
			const { prepareRelease } = await import(
				'@fontsource-utils/publish/review'
			);
			const changed = await prepareRelease(fonts ? fonts.split(',') : [], {
				...options,
				expectedRevision: expectRevision,
			});
			console.log(`${changed.length} packages ready in ${options.out}`);
		});

	packages
		.command('verify <directory>')
		.description(
			'Verify sealed archives offline and optionally extract their text',
		)
		.option('--out <directory>', 'output directory for review files')
		.action(async (directory: string, { out }: { out?: string }) => {
			const { reviewRelease } = await import(
				'@fontsource-utils/publish/review'
			);
			const release = await reviewRelease(directory, out);
			console.log(
				`Verified ${release.changed.length} packages offline. Release SHA-256: ${release.releaseDigest}`,
			);
		});
});
