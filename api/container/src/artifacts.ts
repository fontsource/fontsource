import { decodeDesktopFont, withFontContext } from '@fontsource-utils/core';
import { logger } from '@fontsource-utils/telemetry/logger';
import { zipSync } from 'fflate';
import limitConcur from 'limit-concur';
import { unpackTar } from 'modern-tar';

import {
	type BuildDownloadRequest,
	type BuildPackageRequest,
	type BuildVersionRequest,
	type BuildVersionTag,
	isDesktopSource,
} from '../../shared/build.ts';
import {
	BINARY_CONTENT_TYPES,
	IMMUTABLE_ASSET_CACHE_CONTROL,
} from '../../shared/http-metadata.ts';
import {
	getDownloadKey,
	getStaticAssetKey,
	getVariableAssetKey,
} from '../../shared/storage.ts';
import { fetchPackageTarball } from '../../shared/upstream.ts';
import { isStored, putObject } from './r2.ts';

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

function uploadArtifacts(artifacts: readonly BuiltArtifact[], warming = false) {
	// Probe the next batch while missing assets upload. Neither operation
	// should occupy the other's concurrency slots.
	const probe = limitConcur(8, isStored);
	const upload = limitConcur(8, async (artifact: BuiltArtifact) =>
		putObject(artifact.key, artifact.bytes, {
			cacheControl: IMMUTABLE_ASSET_CACHE_CONTROL,
			contentType: BINARY_CONTENT_TYPES[artifact.extension],
		}),
	);
	return artifacts.map(async (artifact) => {
		if (warming && (await probe(artifact.key, artifact.bytes.byteLength))) {
			return;
		}
		await upload(artifact);
	});
}

const buildStaticArtifacts = async (
	tag: BuildVersionTag,
	packageFiles: ReadonlyMap<string, Uint8Array>,
): Promise<BuiltArtifact[]> => {
	const copyPlan = [...packageFiles].filter(
		([filename]) => filename.endsWith('.woff2') || filename.endsWith('.woff'),
	);
	const convertPlan = copyPlan.filter(([filename]) =>
		isDesktopSource(filename),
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

	return withFontContext(async (ctx) => {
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
	});
};

const buildWebArtifacts = (
	tag: BuildVersionTag,
	packageFiles: ReadonlyMap<string, Uint8Array>,
	assetKey: typeof getVariableAssetKey,
): BuiltArtifact[] => {
	const sources = [...packageFiles].filter(([filename]) =>
		filename.endsWith('.woff2'),
	);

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

// ZIPs and individual downloads must use the same published assets.
async function packageAssets(
	{ tag, mode }: BuildPackageRequest,
	files: ReadonlyMap<string, Uint8Array>,
) {
	const built =
		mode === 'static'
			? await buildStaticArtifacts(tag, files)
			: buildWebArtifacts(
					tag,
					files,
					mode === 'variable' ? getVariableAssetKey : getStaticAssetKey,
				);
	if (!built.length) {
		throw new Error(
			`No ${mode} artifacts published for ${tag.id}@${tag.version}`,
		);
	}
	return built;
}

// Warming is only for files that don't already have a verified registry inventory.
function cacheable(files: BuiltArtifact[], prepared?: boolean) {
	return prepared ? files.filter((file) => file.extension !== 'woff2') : files;
}

const buildPackageArtifacts = async (
	request: BuildPackageRequest,
): Promise<number> => {
	const packageFiles = await readPackageArchive(
		request.tag.id,
		request.tag.version,
		request.mode === 'variable',
	);

	const built = cacheable(
		await packageAssets(request, packageFiles),
		request.prepared,
	);
	await Promise.all(uploadArtifacts(built));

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
			? await packageAssets(
					{ tag: { id, version: request.staticVersion }, mode: 'static' },
					staticPackage,
				)
			: [];
	const variableArtifacts =
		request.variableVersion && variablePackage
			? await packageAssets(
					{ tag: { id, version: request.variableVersion }, mode: 'variable' },
					variablePackage,
				)
			: [];

	const artifacts = [
		...cacheable(staticArtifacts, request.prepared?.static),
		...cacheable(variableArtifacts, request.prepared?.variable),
	];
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
	const warmResults = await Promise.allSettled(
		uploadArtifacts(artifacts, true),
	);
	const warmFailures = warmResults.filter(
		(result) => result.status === 'rejected',
	);
	if (warmFailures.length > 0) {
		const version = request.staticVersion ?? `vf@${request.variableVersion}`;
		logger.warn('Failed to warm individual artifacts', {
			failedCount: warmFailures.length,
			artifactCount: artifacts.length,
			fontId: id,
			version,
			operation: 'artifact.warm',
		});
	}

	return artifacts.length + 1;
};

export const buildArtifacts = async (
	request: BuildVersionRequest,
): Promise<number> =>
	request.mode === 'download'
		? await buildDownloadArtifacts(request)
		: await buildPackageArtifacts(request);
