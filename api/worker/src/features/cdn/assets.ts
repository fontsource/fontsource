import type { PackageOutputManifest } from '@fontsource-utils/registry/package-output';
import { HTTPException } from 'hono/http-exception';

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
	resolved: ResolvedFontRequest,
	file: string,
	sourceFilename: string,
): Promise<void> => {
	try {
		const publishedFiles = await fetchPackageFileList(
			resolved.tag.id,
			resolved.tag.version,
			resolved.tag.isVariable,
		);

		if (!publishedFiles.has(sourceFilename)) {
			throw notFound(
				`Requested file ${file} not found for ${resolved.tag.id}@${resolved.tag.version}`,
			);
		}
	} catch (error) {
		if (
			error instanceof UpstreamNotFoundError &&
			!(await isPackageVersionPublished(
				resolved.tag.id,
				resolved.tag.version,
				resolved.tag.isVariable,
			))
		) {
			throw notFound(`Unable to resolve version "${resolved.tag.version}"`);
		}

		if (error instanceof HTTPException && error.status === 404) {
			throw error;
		}

		console.warn(
			`[cdn] published-file preflight skipped for ${resolved.tag.id}${resolved.tag.isVariable ? ':vf' : ''}@${resolved.tag.version}/${file}`,
			error,
		);
	}
};

const findManifestSource = (
	manifest: PackageOutputManifest,
	tag: ParsedFontTag,
	file: string,
): string | undefined => {
	const sources = manifest.faces.flatMap((face) => face.sources);
	const filename = `${tag.id}-${file}`;
	if (sources.some((source) => source.filename === filename)) {
		return file;
	}
	// Desktop downloads are decoded from the actual static WOFF2; the builder selects TTF or OTF.
	if (!tag.isVariable && (file.endsWith('.ttf') || file.endsWith('.otf'))) {
		const woff2 = `${file.slice(0, -4)}.woff2`;
		if (
			sources.some(
				(source) =>
					source.format === 'woff2' && source.filename === `${tag.id}-${woff2}`,
			)
		) {
			return woff2;
		}
	}
	return undefined;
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
		await ensurePublishedPinnedAsset(resolved, file, sourceFilename);
	}
}
