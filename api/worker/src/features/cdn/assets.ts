import { resolveFontFaces } from '@fontsource-utils/core/css';
import { logger } from '@fontsource-utils/telemetry/logger';
import { HTTPException } from 'hono/http-exception';

import { isDesktopSource } from '../../../../shared/build.ts';
import { buildFontConfig } from '../../../../shared/legacy/font-config.ts';
import {
	fetchPackageFileList,
	isPackageVersionPublished,
	requirePackageFileList,
	UpstreamNotFoundError,
} from '../../../../shared/upstream.ts';
import { notFound } from '../../utils/errors.ts';
import { isPinnedVersion, type ParsedFontTag } from '../font-tag.ts';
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

// Both generations derive desktop downloads from static WOFF2 sources.
export function findAssetSource(
	{ tag, manifest, metadata, axes }: ResolvedFontRequest,
	file: string,
) {
	const source = tag.isVariable ? file : file.replace(/\.(ttf|otf)$/, '.woff2');
	if (source !== file && !isDesktopSource(source)) {
		return;
	}
	const faces = manifest
		? manifest.faces
		: resolveFontFaces(buildFontConfig(metadata, axes));
	const filename = `${tag.id}-${source}`;
	return faces.some((face) =>
		face.sources.some((item) => item.filename === filename),
	)
		? source
		: undefined;
}

export async function requireAsset(
	resolved: ResolvedFontRequest,
	file: string,
) {
	const { tag, manifest } = resolved;
	const sourceFilename = findAssetSource(resolved, file);
	if (sourceFilename) {
		if (!manifest && isPinnedVersion(tag.requestedVersion)) {
			await ensurePublishedPinnedAsset(tag, file, sourceFilename);
		}
		return;
	}
	// The static catalog cannot describe a variable-only fallback. Verify
	// its exact name against the package before starting a cold build.
	if (
		!manifest &&
		tag.isVariable &&
		file.startsWith('fallback-') &&
		file.endsWith('.woff2') &&
		(await requirePackageFileList(tag.id, tag.version, true)).has(file)
	) {
		return;
	}
	throw notFound('Not Found. File does not exist.');
}
