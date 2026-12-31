import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { test as it } from 'node:test';

const workspaces = execFileSync(
	'pnpm',
	['list', '--recursive', '--depth', '-1', '--parseable'],
	{ encoding: 'utf8' },
)
	.trim()
	.split(/\r?\n/)
	.filter((path) => path !== process.cwd())
	.map((path) => ({
		path,
		manifest: JSON.parse(readFileSync(join(path, 'package.json'), 'utf8')),
	}));

it('keeps shared contracts and the compiler independent and npm packages installable', () => {
	const local = new Map(
		workspaces.map(({ manifest }) => [manifest.name, manifest]),
	);
	for (const { manifest } of workspaces) {
		const { name, dependencies, peerDependencies, optionalDependencies } =
			manifest;
		for (const [dependency, specifier] of Object.entries({
			...dependencies,
			...peerDependencies,
			...optionalDependencies,
		})) {
			const target = local.get(dependency);
			assert.ok(
				target || !specifier.startsWith('workspace:'),
				`${name} must use a workspace's own name, not ${dependency}: ${specifier}`,
			);
			if (!target) {
				continue;
			}
			assert.ok(
				manifest.private || !target.private,
				`${name} ships a dependency on private ${dependency}`,
			);
			assert.ok(
				!['@fontsource-utils/core', '@fontsource-utils/formats'].includes(name),
				`${name} must not depend on ${dependency}`,
			);
		}
	}
});

it('includes owned TypeScript files in compiler projects', () => {
	const files = execFileSync(
		'git',
		[
			'ls-files',
			'-co',
			'--exclude-standard',
			'-z',
			'--',
			'*.ts',
			'*.tsx',
			'*.mts',
			'*.cts',
		],
		{ encoding: 'utf8' },
	);
	const missing = new Set(
		files.split('\0').filter((file) => file && existsSync(file)),
	);
	// This fixture must resolve the extracted npm tarball, not the checkout.
	missing.delete('packages/core/scripts/consumer.mts');
	for (const { path, manifest } of workspaces) {
		assert.ok(
			manifest.scripts?.typecheck,
			`Missing typecheck in ${manifest.name}`,
		);
		// Inspect only projects named by the workspace's typecheck commands.
		// Do not execute builds, generators, or any other script contents.
		const { typecheck, 'typecheck:projects': projectsCommand } =
			manifest.scripts;
		assert.ok(
			!projectsCommand ||
				typecheck.split(' && ').includes('pnpm typecheck:projects'),
			`Unused project check in ${manifest.name}`,
		);
		const command = projectsCommand ?? typecheck;
		const projects = command
			.split(' && ')
			.filter((part) => /^tsc(?: |$)/.test(part));
		assert.ok(projects.length, `No compiler project in ${manifest.name}`);
		for (const project of projects) {
			const match =
				/^tsc(?: --noEmit)?(?: (?:-p|--project) (\S+))?(?: --noEmit)?$/.exec(
					project,
				);
			assert.ok(
				match,
				`Unknown typecheck command in ${manifest.name}: ${project}`,
			);
			const config = match[1] ?? 'tsconfig.json';
			const inputs = execFileSync(
				join(path, 'node_modules/.bin/tsc'),
				['-p', config, '--noEmit', '--listFilesOnly'],
				{ cwd: path, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 },
			);
			for (const file of inputs.split('\n')) {
				const owned = file.startsWith(path + sep);
				// This conditional export requires the Worker runtime declarations.
				const worker =
					manifest.name === 'api' &&
					file.endsWith('/packages/telemetry/src/worker.ts');
				if (owned || worker) {
					missing.delete(relative(process.cwd(), file));
				}
			}
		}
	}
	assert.deepEqual([...missing], [], 'Files outside all TypeScript checks');
});
