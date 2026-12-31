import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';

// The write job trusts its own original index, not the preview producer.
// Keep this check dependency-free: nothing is installed on the write runner.
const published: Record<string, Record<string, string>> = JSON.parse(
	await readFile('metadata/published.json', 'utf8'),
);
const staged = execFileSync(
	'git',
	['diff', '--cached', '--raw', '--no-renames', '-z'],
	{ encoding: 'utf8', maxBuffer: 128 * 1024 * 1024 },
).split('\0');

for (let i = 0; i < staged.length - 1; i += 2) {
	const mode = staged[i].split(' ')[1];
	const path = staged[i + 1];
	const match =
		/^fonts\/(?:google|google-icons|fontsource)\/(static|variable)\/([a-z0-9][a-z0-9-]*)\/(?:scss\/metadata\.scss|[a-zA-Z0-9_-][a-zA-Z0-9_.-]*)$/.exec(
			path,
		) ??
		/^metadata\/artifacts\/(static|variable)\/([a-z0-9][a-z0-9-]*)\.json$/.exec(
			path,
		);
	if (!match || (mode !== '100644' && mode !== '000000')) {
		throw new Error('Unexpected preview path or file type');
	}
	const [, kind, id] = match;
	const version = published[id]?.[kind];
	if (version !== undefined && !/^[0-5]\.\d+\.\d+$/.test(version)) {
		throw new Error(`Refusing to change confirmed ${kind} package ${id}`);
	}
}
