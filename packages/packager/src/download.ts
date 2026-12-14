import { createHash } from 'node:crypto';
import { join } from 'node:path';

import type { FontBuildResult } from '@fontsource-utils/core';
import { z } from 'zod';

import { PreparedArtifactSchema } from '../../../api/shared/prepared-artifacts.ts';
import { RegistryIdParamSchema } from '../../../api/shared/registry.ts';
import { writePackage } from './render/package.ts';
import { newOutputPath, stage } from './storage.ts';

export interface DownloadOptions {
	out: string;
	registryUrl?: string;
}

/** Assemble published-shape packages without initializing the font processor. */
export async function downloadPackages(
	ids: string[],
	options: DownloadOptions,
) {
	const families = z.array(RegistryIdParamSchema.shape.id).min(1).parse(ids);
	const origin = new URL(options.registryUrl ?? 'https://api.fontsource.org');
	const output = await newOutputPath(options.out);
	const { temporary, commit, cleanup } = await stage(
		output,
		'.fontsource-download-',
	);
	try {
		for (const id of new Set(families)) {
			const found = new Set<string>();
			const expected = new Set<string>();
			let pinned: string | undefined;
			for (const kind of ['static', 'variable'] as const) {
				const url = new URL(
					`/v1/registry/families/${id}/artifacts/${kind}`,
					origin,
				);
				if (pinned) {
					url.searchParams.set('artifact', pinned);
				}
				const response = await fetch(url);
				if (response.status === 404) {
					continue;
				}
				if (!response.ok) {
					throw new Error(
						`${id}/${kind}: artifact request failed (${response.status})`,
					);
				}
				const artifact = PreparedArtifactSchema.parse(await response.json());
				if (artifact.id !== id || artifact.kind !== kind) {
					throw new Error(`${id}/${kind}: artifact identity mismatch`);
				}
				if (pinned && artifact.artifact !== pinned) {
					throw new Error(`${id}: package kinds use different source builds`);
				}
				pinned = artifact.artifact;
				found.add(kind);
				for (const candidate of ['static', 'variable'] as const) {
					if (artifact.metadata.distribution[candidate]?.length) {
						expected.add(candidate);
					}
				}
				const fonts: FontBuildResult['fonts'] = [];
				const css: FontBuildResult['css'] = [];
				for (const file of artifact.files) {
					const url = new URL(file.url, origin);
					if (url.origin !== origin.origin) {
						throw new Error('Artifact URL must use the registry origin');
					}
					const asset = await fetch(url);
					if (!asset.ok) {
						throw new Error(`${file.path}: download failed (${asset.status})`);
					}
					const bytes = new Uint8Array(await asset.arrayBuffer());
					if (
						bytes.byteLength !== file.size ||
						createHash('sha256').update(bytes).digest('hex') !== file.sha256
					) {
						throw new Error(`${file.path}: artifact integrity mismatch`);
					}
					if (file.path.endsWith('.woff2')) {
						fonts.push({
							filename: file.path,
							format: 'woff2',
							content: bytes,
						});
					} else {
						css.push({
							filename: file.path,
							content: new TextDecoder('utf-8', { fatal: true }).decode(bytes),
						});
					}
				}
				await writePackage(
					join(temporary, kind, id),
					artifact.metadata,
					{
						fonts,
						css,
						faces: artifact.manifest.faces,
						entrypoints: artifact.manifest.entrypoints,
					},
					kind === 'variable',
				);
			}
			if (!found.size) {
				throw new Error(`${id}: no completed artifacts are available`);
			}
			if ([...expected].some((kind) => !found.has(kind))) {
				throw new Error(
					`${id}: missing completed artifacts for a declared package kind`,
				);
			}
		}
		await commit();
	} finally {
		await cleanup();
	}
}
