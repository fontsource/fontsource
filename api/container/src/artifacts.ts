import { createFontContext, decodeDesktopFont } from '@fontsource-utils/core';
import { zipSync } from 'fflate';
import limitConcur from 'limit-concur';
import { unpackTar } from 'modern-tar';

import type {
	BuildDownloadRequest,
	BuildPackageRequest,
	BuildVersionRequest,
	BuildVersionTag,
} from '../../shared/build.ts';
import {
	BINARY_CONTENT_TYPES,
	IMMUTABLE_ASSET_CACHE_CONTROL,
} from '../../shared/http-metadata.ts';
import { logger } from '../../shared/logger.ts';
import {
	getDownloadKey,
	getStaticAssetKey,
	getVariableAssetKey,
} from '../../shared/storage.ts';
import { fetchPackageTarball } from '../../shared/upstream.ts';
import { putObject } from './r2.ts';

interface BuiltArtifact {
	key: string;
	filename: string;
	bytes: Uint8Array;
	extension: 'woff2' | 'woff' | 'ttf' | 'otf';
}

const createArtifact = (
	key: string,
	filename: string,
	bytes: Uint8Array,
	extension: BuiltArtifact['extension'],
): BuiltArtifact => ({
	key,
	filename,
	bytes,
	extension,
});

const getPackageFile = (
	files: ReadonlyMap<string, Uint8Array>,
	filename: string,
): Uint8Array => {
	const bytes = files.get(filename);
	if (!bytes) {
		throw new Error(`Expected npm package file "${filename}" was not found`);
	}

	return bytes;
};

const uploadArtifacts = (
	artifacts: readonly BuiltArtifact[],
): Promise<void>[] =>
	artifacts.map(
		limitConcur(8, async (artifact) => {
			await putObject(artifact.key, artifact.bytes, {
				cacheControl: IMMUTABLE_ASSET_CACHE_CONTROL,
				contentType: BINARY_CONTENT_TYPES[artifact.extension],
			});
		}),
	);

const buildStaticArtifacts = async (
	tag: BuildVersionTag,
	packageFiles: ReadonlyMap<string, Uint8Array>,
): Promise<BuiltArtifact[]> => {
	const copyPlan = [...packageFiles].filter(
		([filename]) => filename.endsWith('.woff2') || filename.endsWith('.woff'),
	);
	const convertPlan = copyPlan.filter(([filename]) =>
		filename.endsWith('.woff2'),
	);

	console.log(
		`[artifacts] static build plan: copy=${copyPlan.length}, convert=${convertPlan.length}`,
	);

	const copied = copyPlan.map(([filename, bytes]) =>
		createArtifact(
			getStaticAssetKey(tag.id, tag.version, filename),
			filename,
			bytes,
			filename.endsWith('.woff2') ? 'woff2' : 'woff',
		),
	);

	if (convertPlan.length === 0) {
		return copied;
	}

	const ctx = createFontContext();
	try {
		const converted = await Promise.all(
			convertPlan.map(
				limitConcur(8, async ([sourceFilename, bytes]) => {
					const { bytes: desktopBytes, extension } = await decodeDesktopFont(
						ctx,
						bytes,
					);
					const filename = sourceFilename.replace(/\.woff2$/, `.${extension}`);

					return createArtifact(
						getStaticAssetKey(tag.id, tag.version, filename),
						filename,
						desktopBytes,
						extension,
					);
				}),
			),
		);

		return [...copied, ...converted];
	} finally {
		ctx.destroy();
	}
};

const buildWebArtifacts = (
	tag: BuildVersionTag,
	packageFiles: ReadonlyMap<string, Uint8Array>,
	assetKey: typeof getVariableAssetKey,
): BuiltArtifact[] => {
	const sources = [...packageFiles].filter(([filename]) =>
		filename.endsWith('.woff2'),
	);
	console.log(`[artifacts] web build plan: files=${sources.length}`);

	return sources.map(([filename, bytes]) =>
		createArtifact(
			assetKey(tag.id, tag.version, filename),
			filename,
			bytes,
			'woff2',
		),
	);
};

const readPackageArchive = async (
	id: string,
	version: string,
	isVariable: boolean,
): Promise<Map<string, Uint8Array>> => {
	const assetPrefix = `package/files/${id}-`;
	const entries = await unpackTar(
		(await fetchPackageTarball(id, version, isVariable)).pipeThrough(
			new DecompressionStream('gzip'),
		),
		{
			strict: true,
			filter: (header) =>
				header.name === 'package/LICENSE' ||
				header.name.startsWith(assetPrefix),
		},
	);

	return new Map(
		entries.flatMap((entry) => {
			if (!entry.data) {
				return [];
			}

			const filename =
				entry.header.name === 'package/LICENSE'
					? 'LICENSE'
					: entry.header.name.slice(assetPrefix.length);
			return [[filename, entry.data]];
		}),
	);
};

const buildPackageArtifacts = async (
	request: BuildPackageRequest,
): Promise<number> => {
	const packageFiles = await readPackageArchive(
		request.tag.id,
		request.tag.version,
		request.mode === 'variable',
	);

	const built =
		request.mode === 'static'
			? await buildStaticArtifacts(request.tag, packageFiles)
			: buildWebArtifacts(
					request.tag,
					packageFiles,
					request.mode === 'variable' ? getVariableAssetKey : getStaticAssetKey,
				);

	if (built.length === 0) {
		throw new Error(
			`No ${request.mode} artifacts published for ${request.tag.id}@${request.tag.version}`,
		);
	}

	await Promise.all(uploadArtifacts(built));

	console.log(
		`[artifacts] built ${built.length} ${request.mode} package artifacts for ${request.tag.id}@${request.tag.version}`,
	);

	return built.length;
};

const buildDownloadArtifacts = async (
	request: BuildDownloadRequest,
): Promise<number> => {
	const { id } = request;
	const [staticPackage, variablePackage] = await Promise.all([
		request.staticVersion
			? readPackageArchive(id, request.staticVersion, false)
			: undefined,
		request.variableVersion
			? readPackageArchive(id, request.variableVersion, true)
			: undefined,
	]);
	const packageWithLicense = staticPackage ?? variablePackage;
	if (!packageWithLicense) {
		throw new Error(`No package versions provided for ${id}`);
	}
	const license = getPackageFile(packageWithLicense, 'LICENSE');
	const staticArtifacts =
		request.staticVersion && staticPackage
			? await buildStaticArtifacts(
					{ id, version: request.staticVersion },
					staticPackage,
				)
			: [];
	const variableArtifacts =
		request.variableVersion && variablePackage
			? buildWebArtifacts(
					{ id, version: request.variableVersion },
					variablePackage,
					getVariableAssetKey,
				)
			: [];
	if (request.staticVersion && staticArtifacts.length === 0) {
		throw new Error(
			`No static artifacts published for ${id}@${request.staticVersion}`,
		);
	}
	if (request.variableVersion && variableArtifacts.length === 0) {
		throw new Error(
			`No variable artifacts published for ${id}@${request.variableVersion}`,
		);
	}

	const artifacts = [...staticArtifacts, ...variableArtifacts];
	const archive = zipSync(
		Object.fromEntries([
			...staticArtifacts.map((artifact) => [
				`static/${id}-${artifact.filename}`,
				artifact.extension === 'ttf' || artifact.extension === 'otf'
					? artifact.bytes
					: [artifact.bytes, { level: 0 }],
			]),
			...variableArtifacts.map((artifact) => [
				`variable/${id}-${artifact.filename}`,
				[artifact.bytes, { level: 0 }],
			]),
			['LICENSE', license],
		]),
	);

	await putObject(
		getDownloadKey(
			id,
			request.staticVersion,
			request.variableVersion,
			request.pinned,
		),
		archive,
		{
			cacheControl: IMMUTABLE_ASSET_CACHE_CONTROL,
			contentType: BINARY_CONTENT_TYPES.zip,
		},
	);
	const warmResults = await Promise.allSettled(uploadArtifacts(artifacts));
	const warmFailures = warmResults.filter(
		(result) => result.status === 'rejected',
	);
	if (warmFailures.length > 0) {
		const version = request.staticVersion ?? `vf@${request.variableVersion}`;
		logger.error(
			{
				failedCount: warmFailures.length,
				artifactCount: artifacts.length,
				fontId: id,
				version,
				err: new AggregateError(
					warmFailures.map((result) => result.reason),
					'Artifact warm uploads failed',
				),
			},
			'[artifacts] failed to warm individual artifacts',
		);
	}

	return artifacts.length + 1;
};

export const buildArtifacts = async (
	request: BuildVersionRequest,
): Promise<number> =>
	request.mode === 'download'
		? await buildDownloadArtifacts(request)
		: await buildPackageArtifacts(request);
