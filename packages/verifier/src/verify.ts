import { execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';

import { affected, specimens } from './specimens.ts';

function changed(base: string) {
	const git = (...args: string[]) =>
		execFileSync('git', args, { cwd: import.meta.dirname, encoding: 'utf8' });
	const ancestor = git('merge-base', '--', 'HEAD', base).trim();
	const tracked = git('diff', '--name-only', '--no-renames', '-z', ancestor);
	const newFiles = git(
		'ls-files',
		'--full-name',
		'-oz',
		'--exclude-standard',
		':/',
	);
	return affected((tracked + newFiles).split('\0'));
}

async function verify() {
	const { values } = parseArgs({
		options: {
			group: { type: 'string' },
			family: { type: 'string' },
			changed: { type: 'boolean' },
			list: { type: 'boolean' },
			base: { type: 'string' },
			compare: { type: 'string' },
			offline: { type: 'boolean' },
			json: { type: 'boolean' },
			help: { type: 'boolean', short: 'h' },
		},
	});
	const { group, family, changed: diff, base, json, compare } = values;
	if (values.help) {
		console.log(
			'mise run verify-fonts -- [--offline] [--list] [--changed [--base REF] | --group NAME | --family ID] [--compare RUN_DIR] [--json]',
		);
		for (const [group, items] of Map.groupBy(specimens, (s) => s.group)) {
			console.log(`${group}: ${items.map((s) => s.id).join(', ')}`);
		}
		return;
	}
	if ([group, family, diff].filter(Boolean).length > 1 || (base && !diff)) {
		throw new Error(
			'Choose one of --changed [--base REF], --family or --group',
		);
	}
	const selected = diff
		? changed(base ?? 'origin/main')
		: specimens.filter(
				(s) => (!group || s.group === group) && (!family || s.id === family),
			);
	if (!diff && !selected.length) {
		throw new Error('No matching specimens; see --help');
	}

	if (values.list) {
		console.log(selected.map((s) => s.id).join(' '));
		return;
	}
	if (!selected.length) {
		console.log(
			json ? '{"families":0,"skipped":true}' : 'SKIP: no font changes',
		);
		return;
	}
	// Selection also runs on CI before core is built.
	const { run } = await import('./run.ts');
	const { messages, summary, failed } = await run(
		selected,
		!!values.offline,
		compare,
	);
	process.exitCode = failed ? 1 : 0;
	if (json) {
		console.log(JSON.stringify(summary));
		return;
	}
	console.log(
		[
			`${failed ? 'FAIL' : 'PASS'}: ${summary.families} families`,
			...messages,
			...(compare ? [`${summary.changes.length} changed files`] : []),
			summary.report,
		].join('\n'),
	);
}

try {
	await verify();
} catch (error) {
	process.exitCode = 2;
	const unavailable = String(error).split('\n')[0];
	if (process.argv.includes('--json')) {
		console.log(JSON.stringify({ unavailable }));
	} else {
		console.error(`UNAVAILABLE: ${unavailable}`);
	}
}
