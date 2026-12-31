import * as css from '@ayuhito/unicode-set/css';
import { createFontContext } from '@fontsource-utils/core';
import { inspectFont } from '@fontsource-utils/core/inspection';
import type { PreparedArtifact } from '@fontsource-utils/formats/prepared-artifacts';

import type { Family, Profile, Sheet } from './data.ts';
import { type Measure, probe } from './measure.ts';

function rangeIndex(ranges: string[], range: string) {
	const existing = ranges.indexOf(range);
	return existing < 0 ? ranges.push(range) - 1 : existing;
}

// Published manifest ranges are taken from the exported faces. Unsubsetted
// packages omit the range; inspect those exact bytes instead of assuming Unicode.
export async function pairingFamily(
	profile: Profile,
	artifacts: PreparedArtifact[],
	measureFace: Measure,
): Promise<Family | undefined> {
	const family: Family = { ...profile, sheets: {}, ranges: [] };
	const { readPreparedFile } = await import(
		'@fontsource-utils/registry/storage'
	);
	let context: Awaited<ReturnType<typeof createFontContext>> | undefined;
	async function inspect(bytes: Uint8Array) {
		context ??= await createFontContext();
		return (await inspectFont(context, bytes)).coverage;
	}
	for (const artifact of artifacts) {
		const { id, kind, files, manifest } = artifact;
		const paths = new Map(files.map((file) => [file.path, file]));
		for (const [key, indices] of Object.entries(manifest.entrypoints)) {
			if (
				!(
					kind === 'variable' ? /^wght(-italic)?\.css$/ : /^\d+(-italic)?\.css$/
				).test(key)
			) {
				continue;
			}
			const first = manifest.faces[indices[0]];
			if (first.style !== (key.includes('italic') ? 'italic' : 'normal')) {
				continue;
			}
			const sheet: Sheet = { weight: String(first.weight), files: [] };
			for (const i of indices) {
				const face = manifest.faces[i];
				const file = face.sources[0].filename;
				const meta = paths.get(`files/${file}`);
				if (
					!meta ||
					face.weight !== first.weight ||
					face.style !== first.style
				) {
					throw new Error(`Inconsistent published sheet: ${id}/${key}`);
				}
				const load = () => readPreparedFile(meta);
				const bytes = face.unicodeRange ? undefined : await load();
				// Package CSS uses compact ranges (U+30-39); expose the registry's
				// canonical form and deduplicate equivalent subsets across weights.
				const coverage = bytes
					? await inspect(bytes)
					: css.parse(face.unicodeRange);
				sheet.files.push({
					file,
					bytes: meta.size,
					range: rangeIndex(family.ranges, css.format(coverage)),
				});
				if (
					kind === 'static' &&
					first.style === 'normal' &&
					Array.from(probe).every((c) => coverage.has(c.charCodeAt(0)))
				) {
					sheet.metrics = await measureFace(
						bytes ?? (await load()),
						meta.sha256,
					);
				}
			}
			family.sheets[key] = sheet;
		}
	}
	if (Object.keys(family.sheets).some((k) => /^\d+\.css$/.test(k))) {
		return family;
	}
	return undefined;
}
