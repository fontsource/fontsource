import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';

// The write job trusts its own original index, not the preview producer.
// Keep this check dependency-free: nothing is installed on the write runner.
function isRecord(input: unknown): input is Record<string, unknown> {
	return !!input && typeof input === 'object' && !Array.isArray(input);
}
const published: unknown = JSON.parse(
	await readFile('metadata/published.json', 'utf8'),
);
if (!isRecord(published)) {
	throw new Error('Invalid published package index');
}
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
	const versions = Object.hasOwn(published, id) ? published[id] : undefined;
	if (versions !== undefined && !isRecord(versions)) {
		throw new Error(`Invalid published versions for ${id}`);
	}
	const version = versions?.[kind];
	if (
		version !== undefined &&
		(kind !== 'static' ||
			typeof version !== 'string' ||
			!/^[0-5]\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/.test(version))
	) {
		throw new Error(`Refusing to change confirmed ${kind} package ${id}`);
	}
}
