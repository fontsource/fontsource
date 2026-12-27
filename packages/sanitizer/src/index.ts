import { execFile } from 'node:child_process';
import {
	lstat,
	mkdtempDisposable,
	readdir,
	readFile,
	writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

export async function inspectFont(bytes: Uint8Array) {
	await using dir = await mkdtempDisposable(join(tmpdir(), 'ots-'));
	const path = join(dir.path, 'font');
	await writeFile(path, bytes);
	// Never request sanitized output. A failed process is not a recoverable diagnostic.
	const { stderr, stdout } = await run('ots-sanitize', [path], {
		env: { PATH: process.env.PATH },
		timeout: 60_000,
		maxBuffer: 8 * 1024 * 1024,
	});
	if (stdout.trim() !== 'File sanitized successfully!') {
		throw new Error(`Unexpected ots-sanitize output: ${stdout}`);
	}
	const errors: string[] = [];
	const warnings: string[] = [];
	for (const line of stderr.split(/\r?\n/)) {
		// OTS also prints "ERROR at ... (function)" source locations for warnings.
		if (!line || line.startsWith('ERROR at ')) {
			continue;
		}
		if (line.startsWith('WARNING: ')) {
			warnings.push(line);
		} else {
			errors.push(line);
		}
	}
	return { errors, warnings };
}

const woff2Signature = Buffer.from('wOF2');

type AllowErrors = (bytes: Uint8Array, errors: string[]) => boolean;

export async function checkFont(
	bytes: Uint8Array,
	label: string,
	allowErrors?: AllowErrors,
) {
	// OTS accepts raw OpenType even when the URL promises a webfont.
	if (/\.woff2$/i.test(label) && !woff2Signature.equals(bytes.subarray(0, 4))) {
		throw new Error(`${label}: expected a WOFF2 file`);
	}
	const { errors, warnings } = await inspectFont(bytes).catch((cause) => {
		throw new Error(`${label}: ots-sanitize failed`, { cause });
	});
	if (warnings.length) {
		console.warn(`${label}: ${[...new Set(warnings)].join('\n')}`);
	}
	if (!errors.length) {
		return;
	}
	const message = `${label}: ${errors.join('; ')}`;
	if (!allowErrors?.(bytes, errors)) {
		throw new Error(message);
	}
	console.warn(`Known OTS errors: ${message}`);
}

export async function checkDirectory(input: string, allowErrors?: AllowErrors) {
	// A trailing slash would make lstat follow a directory symlink.
	const directory = resolve(input);
	if (!(await lstat(directory)).isDirectory()) {
		throw new Error(`Expected directory: ${directory}`);
	}

	const entries = await readdir(directory, {
		recursive: true,
		withFileTypes: true,
	});
	let checked = 0;
	for (const entry of entries) {
		if (entry.isDirectory()) {
			continue;
		}
		const path = resolve(entry.parentPath, entry.name);
		if (!entry.isFile()) {
			throw new Error(`Expected regular file: ${path}`);
		}
		if (!/\.(ttf|otf|woff2)$/i.test(entry.name)) {
			continue;
		}

		console.error(`Checking ${path}`);
		await checkFont(await readFile(path), path, allowErrors);
		checked++;
	}
	if (!checked) {
		throw new Error(`No TTF, OTF or WOFF2 files in ${directory}`);
	}
}
