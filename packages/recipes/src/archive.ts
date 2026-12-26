import { posix } from 'node:path';

import { Unzip, UnzipInflate, unzipSync } from 'fflate';

export function normalizeNotice(text: string) {
	return text.replaceAll('\r\n', '\n').trimEnd();
}

// unzipSync alone can truncate a deflated entry to its declared length.
// Read the central directory first, then count what the stream actually emits.
function extract(bytes: Uint8Array, sizes: Map<string, number>) {
	const files = new Map<string, Uint8Array>();
	const stream = new Unzip((file) => {
		const size = sizes.get(file.name);
		if (size === undefined) {
			return;
		}
		if (files.has(file.name)) {
			throw new Error(`Duplicate ZIP entry: ${file.name}`);
		}
		const output = new Uint8Array(size);
		let offset = 0;
		file.ondata = (error, chunk, final) => {
			if (error) {
				throw error;
			}
			const end = offset + chunk.length;
			if (end > size || (final && end !== size)) {
				throw new Error(`Incorrect ZIP entry size: ${file.name}`);
			}
			output.set(chunk, offset);
			offset = end;
			if (final) {
				files.set(file.name, output);
			}
		};
		file.start();
	});
	stream.register(UnzipInflate);
	// Limit decompression between size checks, even for a misleading header.
	const step = 16 * 1024;
	for (let offset = 0; offset < bytes.length; offset += step) {
		stream.push(
			bytes.subarray(offset, offset + step),
			offset + step >= bytes.length,
		);
	}
	if (files.size !== sizes.size) {
		throw new Error('Incomplete ZIP entries');
	}
	return files;
}

export function unpack(
	bytes: Uint8Array,
	license: string,
	selected: Set<string>,
) {
	const seen = new Set<string>();
	const notices = new Set<string>();
	let total = 0;
	const sizes = new Map<string, number>();
	unzipSync(bytes, {
		filter({ name, attrs, size, originalSize }) {
			if (seen.size >= 10000) {
				throw new Error('Too many ZIP entries');
			}
			if (
				seen.has(name) ||
				/[\\:\p{Cc}]/u.test(name) ||
				name.startsWith('/') ||
				name.includes('//') ||
				name.split('/').includes('..') ||
				attrs >>> 28 === 10
			) {
				throw new Error(
					`Unsafe or duplicate ZIP entry: ${JSON.stringify(name)}`,
				);
			}
			seen.add(name);
			const filename = posix.basename(name);
			if (
				(filename === license && name.split('/').length > 2) ||
				(filename !== license &&
					/^(ofl|licen[cs]e|copyright|notice)([._ -]|$)/i.test(filename))
			) {
				notices.add(posix.dirname(name));
			}
			if (filename !== license && !selected.has(filename)) {
				return false;
			}
			total += Math.max(size, originalSize);
			if (total > 256 * 1024 * 1024) {
				throw new Error('Unpacked fonts exceed 256 MiB');
			}
			sizes.set(name, originalSize);
			return false;
		},
	});
	// The Google Fonts project template wraps the bundle in <repository>-<tag>/.
	const licenses = [...sizes.keys()].filter(
		(name) => posix.basename(name) === license && name.split('/').length <= 2,
	);
	if (licenses.length !== 1) {
		throw new Error(`Expected one ${license} in the release bundle`);
	}
	const root = licenses[0].slice(0, -license.length);
	const parent = posix.dirname(licenses[0]);
	if (notices.has(parent)) {
		throw new Error(
			'Additional license notice in release bundle; review manually',
		);
	}
	const files = extract(bytes, sizes);
	const fonts = new Map<string, Uint8Array>();
	for (const [name, data] of files) {
		if (!name.startsWith(root) || !/\.(otf|ttf)$/i.test(name)) {
			continue;
		}
		// A nearer notice may give a particular edition different terms.
		for (
			let dir = posix.dirname(name);
			dir !== '.' && dir !== parent;
			dir = posix.dirname(dir)
		) {
			if (notices.has(dir)) {
				throw new Error(`Nested license for ${name}; review manually`);
			}
		}
		const filename = posix.basename(name);
		if (fonts.has(filename)) {
			throw new Error(`Ambiguous filename: ${filename}`);
		}
		fonts.set(filename, data);
	}
	const licenseText = files.get(licenses[0]);
	if (!licenseText) {
		throw new Error(`Missing ${license}`);
	}
	const notice = normalizeNotice(
		new TextDecoder('utf-8', { fatal: true }).decode(licenseText),
	);
	if (!/SIL OPEN FONT LICENSE,?\s+Version\s+1\.1\b(?!\.\d)/i.test(notice)) {
		throw new Error('Expected an OFL 1.1 notice in the release bundle');
	}
	return { fonts, licenseText, notice };
}
