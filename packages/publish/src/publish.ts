import { spawnSync } from 'node:child_process';
import { mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

import { json } from '@fontsource-utils/packager';
import { fetchRegistryInput } from '@fontsource-utils/registry/client';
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
		new URL(`https://registry.npmjs.org/${name}/${version}`),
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

async function publishOne(root: string, entry: Candidate, archive: string) {
	const { name, version } = entry;
	let remote = await npmPackage(name, version);
	if (!remote) {
		// A gap in immutable versions is not permission to roll latest back.
		const latest = await npmPackage(name, 'latest');
		if (latest && compareLatest(latest.version, version) >= 0) {
			throw new Error(
				`Refusing to replace npm latest ${latest.version} with ${version}`,
			);
		}
		// Never pass the mutable review path to npm. Recheck the bytes copied into our private directory.
		await writeFile(archive, await readTarball(root, entry), { flag: 'wx' });
		const result = spawnSync(
			'npm',
			[
				'publish',
				archive,
				'--ignore-scripts',
				'--access',
				'public',
				'--tag',
				'latest',
				'--provenance',
				'--registry=https://registry.npmjs.org/',
				'--@fontsource:registry=https://registry.npmjs.org/',
				'--@fontsource-variable:registry=https://registry.npmjs.org/',
			],
			{ encoding: 'utf8' },
		);
		await rm(archive, { force: true });
		// npm can accept the bytes even when the runner loses the acknowledgement.
		remote = await npmPackage(name, version);
		// An acknowledged upload may not yet be visible at the read endpoint.
		for (const wait of [2000, 5000, 10000]) {
			if (remote || result.status !== 0) {
				break;
			}
			await delay(wait);
			remote = await npmPackage(name, version);
		}
		if (!remote) {
			if (result.status === 0) {
				throw new Error('Not yet visible on npm; recheck before retrying');
			}
			// Do not copy npm output, which can contain credentials, into the receipt.
			const code = /^npm (?:error|ERR!) code (E[A-Z0-9_]+)$/m.exec(
				result.stderr ?? '',
			)?.[1];
			throw new Error(
				`npm publish failed (${code ?? result.status ?? 'spawn error'}); check access and provenance permissions`,
			);
		}
	}
	if (remote.dist?.integrity !== entry.integrity) {
		throw new Error('Registry integrity does not match the sealed tarball');
	}
}

export async function publishRelease(root: string, seals: Seals) {
	const { changed, releaseDigest } = await verifyRelease(root, seals);
	await rm(join(root, 'publication.json'), { force: true });
	const temp = await mkdtemp(join(tmpdir(), 'fontsource-publish-'));
	const verified: string[] = [];
	const failed: { name: string; message: string }[] = [];
	try {
		for (const entry of changed) {
			try {
				await publishOne(
					root,
					entry,
					join(temp, `${entry.kind}-${entry.id}.tgz`),
				);
			} catch (error) {
				failed.push({
					name: entry.name,
					message: error instanceof Error ? error.message : String(error),
				});
				continue;
			}
			verified.push(entry.name);
			console.log(`Verified ${entry.name}@${entry.version}`);
		}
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
	} finally {
		await rm(temp, { recursive: true, force: true });
	}
}
