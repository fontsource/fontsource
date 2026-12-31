import {
	fontFilename,
	matchesFile,
	normalizeNotice,
	noticeFilename,
	noticeLimit,
	recognizedNotice,
	requireOfl,
} from './archive.ts';
import { downloadAsset, type ReleaseInfo } from './github.ts';
import type { Selection } from './recipe.ts';

export function noticeUrl(config: Selection, revision: string) {
	return `https://raw.githubusercontent.com/${config.repository}/${revision}/${config.noticePath}`;
}

export async function looseFonts(
	{ repository, license, creditFile, requireReleaseNotice }: Selection,
	info: ReleaseInfo,
	patterns: string[],
	notice: string,
) {
	requireOfl(notice);
	let supplement: string | undefined;
	const fonts = new Map<string, Uint8Array>();
	const inventory = new Set<string>();
	const seen = new Set<string>();
	const selected: ReleaseInfo['assets'] = [];
	let total = 0;
	for (const item of info.assets) {
		const { name, size } = item;
		const isNotice = name === license || noticeFilename(name);
		if (!isNotice && !fontFilename(name)) {
			continue;
		}
		if (seen.has(name) || /[\\/:\p{Cc}]/u.test(name)) {
			throw new Error('Unsafe or duplicate release filename');
		}
		seen.add(name);
		if (!isNotice) {
			inventory.add(name);
			if (!matchesFile(name, patterns)) {
				continue;
			}
		}
		total += size;
		if (
			!size ||
			selected.length >= 128 ||
			total > 128 * 1024 * 1024 ||
			(isNotice && size > noticeLimit)
		) {
			throw new Error('Release files exceed download limits');
		}
		selected.push(item);
	}
	if ((requireReleaseNotice || creditFile) && !seen.has(license)) {
		throw new Error(`Expected ${license} alongside the release files`);
	}
	for (const item of selected) {
		const { name } = item;
		const { bytes } = await downloadAsset(repository, info.tag_name, item);
		if (name === creditFile && name !== license) {
			supplement = normalizeNotice(bytes);
		} else if (!inventory.has(name)) {
			if (!recognizedNotice(name, license, bytes, notice)) {
				throw new Error(`Additional or changed release notice: ${name}`);
			}
		} else {
			fonts.set(name, bytes);
		}
	}
	return {
		fonts,
		inventory,
		notice,
		supplement,
		credits: new Map<string, string>(),
	};
}
