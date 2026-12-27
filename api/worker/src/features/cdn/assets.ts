import type { PackageOutputManifest } from '@fontsource-utils/formats/package-output';
import { logger } from '@fontsource-utils/telemetry/logger';
import { HTTPException } from 'hono/http-exception';

import { isDesktopSource } from '../../../../shared/build.ts';
import {
	findFontPackageEntry,
	resolveFontPackageManifest,
} from '../../../../shared/font-package-manifest.ts';
import {
	fetchPackageFileList,
	isPackageVersionPublished,
	requirePackageFileList,
	UpstreamNotFoundError,
} from '../../../../shared/upstream.ts';
import { notFound } from '../../utils/errors.ts';
import type { ParsedFontTag } from '../font-tag.ts';
import type { ResolvedFontRequest } from './resolve.ts';

const ensurePublishedPinnedAsset = async (
	tag: ParsedFontTag,
	file: string,
	sourceFilename: string,
): Promise<void> => {
	try {
		const publishedFiles = await fetchPackageFileList(
			tag.id,
			tag.version,
			tag.isVariable,
		);

		if (!publishedFiles.has(sourceFilename)) {
			throw notFound(
				`Requested file ${file} not found for ${tag.id}@${tag.version}`,
			);
		}
	} catch (error) {
		if (
			error instanceof UpstreamNotFoundError &&
			!(await isPackageVersionPublished(tag.id, tag.version, tag.isVariable))
		) {
			throw notFound(`Unable to resolve version "${tag.version}"`);
		}

		if (error instanceof HTTPException && error.status === 404) {
			throw error;
		}

		logger.warn('Skipped published-file preflight', {
			operation: 'cdn.preflight',
			variable: tag.isVariable,
			status: error instanceof HTTPException ? error.status : undefined,
		});
	}
};

const findManifestSource = (
	manifest: PackageOutputManifest,
	tag: ParsedFontTag,
	file: string,
): string | undefined => {
	// Validated package manifests contain only WOFF2 sources. Desktop
	// downloads are decoded from the matching static source.
	const source = tag.isVariable ? file : file.replace(/\.(ttf|otf)$/, '.woff2');
	if (source !== file && !isDesktopSource(source)) {
		return undefined;
	}
	const filename = `${tag.id}-${source}`;
	return manifest.faces.some((face) =>
		face.sources.some((item) => item.filename === filename),
	)
		? source
		: undefined;
};

export async function requireAsset(
	resolved: ResolvedFontRequest,
	file: string,
	pinnedVersion: boolean,
) {
	const { tag } = resolved;
	const sourceFilename = resolved.manifest
		? findManifestSource(resolved.manifest, tag, file)
		: findFontPackageEntry(
				resolveFontPackageManifest(resolved.metadata, resolved.axes),
				{ file, isVariable: tag.isVariable },
			)?.sourceFilename;
	if (!sourceFilename) {
		// The static catalog cannot describe a variable-only fallback. Verify
		// its exact name against the package before starting a cold build.
		if (
			resolved.manifest ||
			!tag.isVariable ||
			!file.startsWith('fallback-') ||
			!file.endsWith('.woff2') ||
			!(await requirePackageFileList(tag.id, tag.version, true)).has(file)
		) {
			throw notFound('Not Found. File does not exist.');
		}
	} else if (pinnedVersion && !resolved.manifest) {
		await ensurePublishedPinnedAsset(tag, file, sourceFilename);
	}
}
