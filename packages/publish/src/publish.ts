import { execFile } from 'node:child_process';
import { mkdtempDisposable, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import timers from 'node:timers/promises';
import { promisify } from 'node:util';

import { json } from '@fontsource-utils/packager';
import { forEachConcurrent } from '@fontsource-utils/packager/storage';
import {
	fetchRegistryInput,
	npmCooldown,
	npmOrigin,
} from '@fontsource-utils/registry/client';
import { compareStrings } from '@fontsource-utils/registry/content';
import { z } from 'zod';

import { PackageSchema } from './baseline.ts';
import {
	type Candidate,
	readTarball,
	type Seals,
	verifyRelease,
} from './tarball.ts';

const NpmPackageSchema = PackageSchema.extend({
	dist: z.object({ integrity: z.string().startsWith('sha512-') }).optional(),
});

// Only an explicit 404 means that an immutable version is free.
export async function npmPackage(name: string, version: string) {
	const response = await fetchRegistryInput(
		new URL(`${npmOrigin}/${name}/${version}`),
		{ redirect: 'error' },
	);
	if (response.status === 404) {
		return;
	}
	if (!response.ok) {
		throw new Error(
			`Cannot resolve ${name}@${version}: npm returned ${response.status}`,
		);
	}
	const published = NpmPackageSchema.parse(await response.json());
	if (
		published.name !== name ||
		(version !== 'latest' && published.version !== version)
	) {
		throw new Error(`npm package identity mismatch for ${name}@${version}`);
	}
	return published;
}

// PackageSchema admits only stable versions and historical -rc.N versions.
// The candidate is always stable, so an RC at the same core is older.
export function compareLatest(latest: string, candidate: string) {
	const [core, rc] = latest.split('-rc.');
	const comparison = core.localeCompare(candidate, 'en', { numeric: true });
	return comparison || (rc === undefined ? 0 : -1);
}

const run = promisify(execFile);

async function upload(archive: string) {
	await npmCooldown.wait();
	const args = [
		'publish',
		archive,
		'--ignore-scripts',
		'--access',
		'public',
		'--tag',
		'latest',
		'--provenance',
		'--fetch-retries=0',
		`--registry=${npmOrigin}/`,
		`--@fontsource:registry=${npmOrigin}/`,
		`--@fontsource-variable:registry=${npmOrigin}/`,
	];
	try {
		await run('npm', args);
	} catch (error) {
		// Only retain the error code. npm diagnostics may contain credentials.
		const stderr =
			error instanceof Error && 'stderr' in error ? String(error.stderr) : '';
		const code = /^npm (?:error|ERR!) code (E[A-Z0-9_]+)$/m.exec(stderr)?.[1];
		if (code === 'E429') {
			// The CLI does not expose response headers.
			npmCooldown.pause(60_000);
		}
		return code ?? 'unknown';
	}
}

async function publishMissing(root: string, entry: Candidate, temp: string) {
	const { name, version } = entry;
	const latest = await npmPackage(name, 'latest');
	if (latest && compareLatest(latest.version, version) >= 0) {
		throw new Error(
			`Refusing to replace npm latest ${latest.version} with ${version}`,
		);
	}
	const archive = join(temp, `${entry.kind}-${entry.id}.tgz`);
	await writeFile(archive, await readTarball(root, entry), { flag: 'wx' });
	const failure = await upload(archive);
	await rm(archive, { force: true });

	// Even a failed command may have published. Retry reads, never the upload.
	for (const wait of [0, 2000, 5000, 10000]) {
		if (wait) {
			await timers.setTimeout(wait);
		}
		const remote = await npmPackage(name, version);
		if (remote) {
			return remote;
		}
	}
	throw new Error(
		failure
			? `npm publish failed (${failure})`
			: 'Not yet visible on npm; recheck before retrying',
	);
}

export async function publishRelease(root: string, seals: Seals) {
	const { changed, releaseDigest } = await verifyRelease(root, seals);
	await rm(join(root, 'publication.json'), { force: true });
	await using temp = await mkdtempDisposable(
		join(tmpdir(), 'fontsource-publish-'),
	);
	const verified: string[] = [];
	const failed: { name: string; message: string }[] = [];
	async function publish(entry: Candidate) {
		const { name, version } = entry;
		try {
			const remote =
				(await npmPackage(name, version)) ??
				(await publishMissing(root, entry, temp.path));
			if (remote.dist?.integrity !== entry.integrity) {
				throw new Error('Registry integrity does not match the sealed tarball');
			}
			verified.push(name);
			console.log(`Verified ${name}@${version}`);
		} catch (error) {
			failed.push({
				name,
				message: error instanceof Error ? error.message : String(error),
			});
		}
	}
	await forEachConcurrent(changed, publish, 8);
	verified.sort();
	failed.sort((a, b) => compareStrings(a.name, b.name));
	const receipt = join(root, `.publication-${crypto.randomUUID()}.json`);
	await writeFile(receipt, json({ releaseDigest, verified, failed }), {
		flag: 'wx',
		flush: true,
	});
	await rename(receipt, join(root, 'publication.json'));
	if (failed.length) {
		throw new Error(
			failed.map((row) => `${row.name}: ${row.message}`).join('\n'),
		);
	}
}
