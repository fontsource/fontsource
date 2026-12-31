import { mkdtempDisposable, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { compareStrings } from '@fontsource-utils/formats/content';
import { json } from '@fontsource-utils/packager';
import { forEachConcurrent } from '@fontsource-utils/registry/concurrency';
import { npmCooldown, npmOrigin } from '@fontsource-utils/registry-client';
import { logger } from '@fontsource-utils/telemetry/logger';
import { compareVersions } from 'compare-versions';
import { type Output, x } from 'tinyexec';

import { needsDeprecation, npmPackage } from './npm.ts';
import {
	type Candidate,
	jobRelease,
	readTarball,
	type Seals,
	verifyRelease,
} from './tarball.ts';

async function publishMissing(root: string, entry: Candidate, temp: string) {
	const { name, version } = entry;
	const latest = await npmPackage(name, 'latest');
	if (latest && compareVersions(latest.version, version) >= 0) {
		throw new Error(
			`Refusing to replace npm latest ${latest.version} with ${version}`,
		);
	}
	const archive = join(temp, `${entry.kind}-${entry.id}.tgz`);
	await writeFile(archive, await readTarball(root, entry), { flag: 'wx' });
	try {
		await runNpm('publish', [
			archive,
			'--ignore-scripts',
			'--access',
			'public',
			'--tag',
			'latest',
			'--provenance',
		]);
	} finally {
		await rm(archive, { force: true });
	}
}

async function runNpm(
	operation: 'publish' | 'deprecate',
	parameters: string[],
) {
	await npmCooldown.wait();
	const args = [
		operation,
		...parameters,
		'--fetch-retries=0',
		`--registry=${npmOrigin}/`,
		`--@fontsource:registry=${npmOrigin}/`,
		`--@fontsource-variable:registry=${npmOrigin}/`,
	];
	let result: Output;
	try {
		result = await x('npm', args, { nodePath: false });
	} catch {
		// biome-ignore lint/style/useErrorCause: npm spawn errors can include credentials and command arguments.
		throw new Error(`npm ${operation} failed (spawn error)`);
	}
	if (result.exitCode === 0) {
		return;
	}
	// Only retain the error code. npm diagnostics may contain credentials.
	const code = /^npm (?:error|ERR!) code (E[A-Z0-9_]+)$/m.exec(
		result.stderr,
	)?.[1];
	if (code === 'E429') {
		// The CLI does not expose response headers.
		npmCooldown.pause(60_000);
	}
	throw new Error(`npm ${operation} failed (${code ?? 'unknown'})`);
}

export async function publishJob() {
	const run = jobRelease('publish');
	await publishRelease(run.release, run);
}

if (import.meta.main) {
	await publishJob();
}

export async function publishRelease(root: string, seals: Seals) {
	const { changed, deprecations, releaseDigest } = await verifyRelease(
		root,
		seals,
	);
	const receipt = join(root, 'publication.json');
	await rm(receipt, { force: true });
	await using temp = await mkdtempDisposable(
		join(tmpdir(), 'fontsource-publish-'),
	);
	const verified: string[] = [];
	const failed: { name: string; message: string }[] = [];
	async function record(name: string, operation: () => Promise<void>) {
		try {
			await operation();
			verified.push(name);
		} catch (error) {
			failed.push({
				name,
				message: error instanceof Error ? error.message : String(error),
			});
		}
	}

	function publish(entry: Candidate) {
		const { name, version } = entry;
		return record(name, async () => {
			const remote = await npmPackage(name, version);
			if (!remote) {
				await publishMissing(root, entry, temp.path);
			} else if (remote.dist?.integrity !== entry.integrity) {
				throw new Error('Registry integrity does not match the sealed tarball');
			}
			logger.info(remote ? 'Verified existing package' : 'Published package', {
				operation: 'release.publish',
				packageName: name,
				version,
			});
		});
	}
	await forEachConcurrent(changed, publish, 8);
	for (const warning of deprecations ?? []) {
		const { name, message } = warning;
		await record(name, async () => {
			// A previous run may have succeeded before its receipt was written.
			if (await needsDeprecation(warning)) {
				await runNpm('deprecate', [`${name}@*`, message]);
			}
			logger.info('Applied npm deprecation', {
				operation: 'release.deprecate',
				packageName: name,
			});
		});
	}
	verified.sort();
	failed.sort((a, b) => compareStrings(a.name, b.name));
	const pending = join(root, `.publication-${crypto.randomUUID()}.json`);
	await writeFile(pending, json({ releaseDigest, verified, failed }), {
		flag: 'wx',
		flush: true,
	});
	await rename(pending, receipt);
	if (failed.length) {
		throw new Error(
			failed.map((row) => `${row.name}: ${row.message}`).join('\n'),
		);
	}
}
