import { posix } from 'node:path';

import { sha256 } from '@fontsource-utils/formats/content';
import { Unzip, UnzipInflate, unzipSync } from 'fflate';

const creditFilename = /^(authors?|credits?|attribution)([._ -]|$)/i;
export function fontFilename(name: string) {
	return /\.(ttf|otf)$/i.test(name);
}
export function noticeFilename(name: string) {
	if (fontFilename(name)) {
		return false;
	}
	return (
		creditFilename.test(name) ||
		/^(ofl|licen[cs]e|copyright|notice)([._ -]|$)/i.test(name)
	);
}
export const noticeLimit = 1024 * 1024;

export function normalizeNotice(bytes: Uint8Array) {
	const text = new TextDecoder('utf-8', {
		fatal: true,
		ignoreBOM: true,
	}).decode(bytes);
	// Limit trimming to ASCII spaces, tabs and final line breaks. Match each
	// run only once, even on long untrusted lines.
	return text
		.replaceAll('\r\n', '\n')
		.replace(/(?<![ \t\n])[ \t\n]+$/, '')
		.replaceAll(/(?<![ \t])[ \t]+\n/g, '\n');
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
				throw new SelectionError(`Incorrect ZIP entry size: ${file.name}`);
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

// SIL's standalone FAQ is documentation, not another license. Only recognize
// the reviewed text; publishers can put additional credits in similarly named files.
const oflFaq = new Set([
	'00667810200876fefbdc9eeaac1eb4274e8811488b26684e729441d4f5322ab8', // 1.1 update 5, Brass Mono v1.101
	'5ebd6a4944ec93410fa8a697b20b9eda1a122a19a7e3d9c3f9cfd17857a54469', // 1.1 update 6, Charis v6.200
	'90ab07a45534d16325233faaa9e8af6162a8f22f4019821d9bfc477fe106d43e', // 1.1 update 7, Charis v7.000
]);

export function recognizedNotice(
	name: string,
	license: string,
	bytes: Uint8Array,
	notice: string,
) {
	const filename = posix.basename(name);
	try {
		const text = normalizeNotice(bytes);
		if (filename !== license && filename === 'OFL-FAQ.txt') {
			return oflFaq.has(sha256(text));
		}
		return (
			(filename === license || /^(ofl|licen[cs]e)(\.txt)?$/i.test(filename)) &&
			text === notice
		);
	} catch {
		// Undecodable notices require the same manual review as different credits.
		return false;
	}
}

// Bare names match anywhere under the notice. Paths are relative to it.
// Brackets in variable font filenames are literal unless a wildcard is used.
export function matchesFile(path: string, selectors: string[]) {
	return selectors.some((pattern) => {
		const value = pattern.includes('/') ? path : posix.basename(path);
		return /[*?]/.test(pattern)
			? posix.matchesGlob(value, pattern)
			: value === pattern;
	});
}

// Notices govern descendants. ZIP paths may be deep, so only retain
// directories with notices when the index is available.
export function includeParents(
	dirs: Set<string>,
	path: string,
	notices?: ReadonlyMap<string, unknown>,
) {
	let dir = posix.dirname(path);
	while (!dirs.has(dir)) {
		if (!notices || notices.has(dir)) {
			dirs.add(dir);
		}
		const parent = posix.dirname(dir);
		if (parent === dir) {
			break;
		}
		dir = parent;
	}
}

// Selection-specific failures can be retried separately for shared ZIPs.
export class SelectionError extends Error {}

export function requireOfl(notice: string) {
	if (!/SIL OPEN FONT LICENSE,?\s+Version\s+1\.1\b(?!\.\d)/i.test(notice)) {
		throw new Error('Expected an OFL 1.1 notice in the release bundle');
	}
}
export function unpack(
	bytes: Uint8Array,
	license: string,
	selectors: string[],
	creditFile?: string,
) {
	const seen = new Set<string>();
	const licenses: string[] = [];
	const notices = new Map<string, Map<string, number>>();
	const candidates = new Map<string, { size: number; originalSize: number }>();
	const sizes = new Map<string, number>();
	unzipSync(bytes, {
		filter({ name, attrs, size, originalSize }) {
			if (seen.size >= 10000) {
				throw new Error('Too many ZIP entries');
			}
			const parts = name.split('/');
			if (
				seen.has(name) ||
				/[\\:\p{Cc}]/u.test(name) ||
				name.startsWith('/') ||
				name.includes('//') ||
				parts.some((part) => part === '.' || part === '..') ||
				attrs >>> 28 === 10
			) {
				throw new Error(
					`Unsafe or duplicate ZIP entry: ${JSON.stringify(name)}`,
				);
			}
			seen.add(name);
			// A directory named ofl/ or licenses/ is not a notice.
			if (name.endsWith('/')) {
				if (originalSize !== 0) {
					throw new Error('Nonempty ZIP directory');
				}
				// Validate the emitted length too, even for a claimed empty entry.
				sizes.set(name, 0);
				return false;
			}
			const filename = posix.basename(name);
			// The Google Fonts template may wrap its bundle in <repository>-<tag>/.
			const bundledLicense = filename === license && parts.length <= 2;
			if (bundledLicense) {
				licenses.push(name);
			}
			if (filename === license || noticeFilename(filename)) {
				const dir = posix.dirname(name);
				const entries = notices.get(dir) ?? new Map<string, number>();
				entries.set(name, originalSize);
				notices.set(dir, entries);
			} else if (fontFilename(name)) {
				candidates.set(name, { size, originalSize });
			}
			return false;
		},
	});
	// A root notice may be repeated beside the fonts. With no root,
	// two sibling notice directories still leave the intended edition ambiguous.
	const licensePath = licenses.includes(license)
		? license
		: licenses.length === 1
			? licenses[0]
			: undefined;
	if (!licensePath) {
		throw new Error(`Expected one ${license} in the release bundle`);
	}
	const root = licensePath.slice(0, -license.length);
	const parent = posix.dirname(licensePath);
	const inventory = new Set<string>();
	let total = 0;
	const dirs = new Set(['.', parent]);
	for (const [name, { size, originalSize }] of candidates) {
		if (!name.startsWith(root)) {
			continue;
		}
		const path = name.slice(root.length);
		inventory.add(path);
		if (!matchesFile(path, selectors)) {
			continue;
		}
		total += Math.max(size, originalSize);
		if (total > 256 * 1024 * 1024) {
			throw new SelectionError('Unpacked fonts exceed 256 MiB');
		}
		sizes.set(name, originalSize);
		includeParents(dirs, name, notices);
	}
	// Only inspect notices governing a selected font. Keep the same aggregate
	// extraction budget and never accept a different or partial notice.
	for (const dir of dirs) {
		for (const [name, size] of notices.get(dir) ?? []) {
			total += size;
			if (size > noticeLimit || total > 256 * 1024 * 1024) {
				throw new SelectionError('License notice exceeds size limit');
			}
			sizes.set(name, size);
		}
	}
	const files = extract(bytes, sizes);
	const licenseText = files.get(licensePath);
	if (!licenseText) {
		throw new Error(`Missing ${license}`);
	}
	const notice = normalizeNotice(licenseText);
	requireOfl(notice);
	const supplementPath = creditFile && root + creditFile;
	let supplement: string | undefined;
	const credits = new Map<string, string>();
	const fonts = new Map<string, Uint8Array>();
	for (const [name, data] of files) {
		if (name.endsWith('/')) {
			continue;
		}
		const dir = posix.dirname(name);
		if (notices.get(dir)?.has(name)) {
			if (name === supplementPath && name !== licensePath) {
				supplement = normalizeNotice(data);
				continue;
			}
			if (name !== licensePath && creditFilename.test(posix.basename(name))) {
				credits.set(posix.relative(parent, name), sha256(data));
				continue;
			}
			if (
				name !== licensePath &&
				!recognizedNotice(name, license, data, notice)
			) {
				if (dir === '.' || dir === parent) {
					throw new Error(
						'Additional license notice in release bundle; review manually',
					);
				}
				throw new SelectionError(`Nested license for ${name}; review manually`);
			}
		} else {
			fonts.set(name.slice(root.length), data);
		}
	}
	return { fonts, notice, inventory, credits, supplement };
}
