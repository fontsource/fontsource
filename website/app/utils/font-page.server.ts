import {
	type GetPackageOutputResponse,
	getFont,
	getFontStats,
	getPackageOutput,
	getRegistryFamily,
	getRegistryFamilySymbols,
	getRegistrySourceCapabilities,
	getRegistrySubset,
	getVariableFont,
	type ListPublishedPackagesResponse,
	listPublishedPackages,
	listRegistryLanguages,
} from '@/generated/api';
import { getJsDelivrPackageUrl } from '@/utils/cdn';
import type { FontPackage } from '@/utils/font-package';
import {
	loadOptionalRegistryData,
	loadRequiredRegistryData,
} from '@/utils/registry-request.server';
import { loadPreparedPreview } from './prepared-preview.server';

const presentOutput = (
	output: Pick<GetPackageOutputResponse, 'metadata' | 'manifest'>,
	kind: 'static' | 'variable',
	version: string,
	variableAvailable: boolean,
): FontPackage => {
	const family = output.metadata;
	// OpenAPI renders template-literal font styles as string; API validates this schema.
	const manifest = output.manifest as NonNullable<FontPackage['manifest']>;
	const faces = manifest.faces;
	const variable =
		kind === 'variable'
			? {
					family: family.family,
					axes: Object.fromEntries(
						faces.flatMap((face) =>
							(face.axes ?? []).map((axis) => [
								axis.tag,
								{
									min: String(axis.min),
									max: String(axis.max),
									default: String(axis.default),
									step: '1',
								},
							]),
						),
					),
				}
			: undefined;
	const category =
		family.classifications
			.map((value) => (value === 'slab-serif' ? 'serif' : value))
			.find((value) => value !== 'symbols') ??
		(family.symbols?.inputModes.includes('name-ligature') ? 'icons' : 'other');
	return {
		version,
		manifest,
		variable,
		metadata: {
			id: family.id,
			family: family.family,
			category,
			weights: [
				...new Set(
					faces.flatMap((face) =>
						typeof face.weight === 'number'
							? [face.weight]
							: [
									Number(
										variable?.axes.wght?.default ?? face.weight.split(' ')[0],
									),
								],
					),
				),
			],
			styles: [...new Set(faces.map((face) => face.style))],
			defSubset:
				family.distribution.characters.type === 'subsets'
					? family.distribution.characters.defaultSubset
					: faces[0].subset,
			variable: variableAvailable,
			version,
			lastModified: family.sourceModified,
			source: family.project?.repository ?? '',
		},
	};
};

const loadVersions = async (id: string, signal: AbortSignal) => {
	const versions = (await listPublishedPackages({ signal }))[id];
	if (!versions) {
		throw new Response('Font not found', { status: 404 });
	}
	return versions;
};

const loadFontUsePage = async (
	id: string,
	signal: AbortSignal,
	versions?: ListPublishedPackagesResponse[string],
) => {
	const options = { signal };
	versions ??= await loadVersions(id, signal);
	const registry = await loadRequiredRegistryData(
		getRegistryFamily({ id }, options),
		signal,
		'Font registry record',
	);
	const variableAvailable = Boolean(versions.variable);
	const loadPackage = async (
		kind: 'static' | 'variable',
		version?: string,
	): Promise<FontPackage | undefined> => {
		if (!version) {
			return;
		}
		if (Number(version.split('.')[0]) < 6) {
			const { variants: _variants, ...legacy } = await getFont({ id }, options);
			const variable =
				kind === 'variable'
					? await getVariableFont({ id }, options)
					: undefined;
			const characters = registry.distribution.characters;
			const subsetDefinitions =
				characters.type === 'subsets' &&
				characters.slicing &&
				characters.slicingSubset
					? [
							{
								...(await getRegistrySubset(
									{ id: characters.slicing },
									options,
								)),
								id: characters.slicingSubset,
							},
						]
					: [];
			return { version, legacy, metadata: legacy, variable, subsetDefinitions };
		}
		const output = await getPackageOutput({ id, kind, version }, options);
		return presentOutput(output, kind, version, variableAvailable);
	};
	// Resolve each scope separately: releases need not share a version or generation.
	const [staticPackage, variablePackage] = await Promise.all([
		loadPackage('static', versions.static),
		loadPackage('variable', versions.variable),
	]);
	const selected = variablePackage ?? staticPackage;
	if (!selected) {
		throw new Response('Font not found', { status: 404 });
	}
	return {
		metadata: selected.metadata,
		variable: variablePackage?.variable,
		registry,
		packages: { static: staticPackage, variable: variablePackage },
		previewStylesheet: getJsDelivrPackageUrl(
			`@fontsource${variablePackage ? '-variable' : ''}/${id}`,
			selected.version,
			'index.css',
		),
	};
};

// The website presents the completed build. Only the install page needs the npm payloads.
const loadFontPageBase = async (id: string, signal: AbortSignal) => {
	const versions = await loadVersions(id, signal);
	const kind = versions.variable ? 'variable' : 'static';
	const { prepared } = await loadPreparedPreview(id, kind, signal);
	if (!prepared) {
		return loadFontUsePage(id, signal, versions);
	}
	const version = versions[kind];
	if (!version) {
		throw new Response('Font not found', { status: 404 });
	}
	const { metadata, variable } = presentOutput(
		prepared.output,
		kind,
		version,
		Boolean(versions.variable),
	);
	return {
		metadata,
		variable,
		registry: prepared.output.metadata,
		previewStylesheet: prepared.href,
	};
};

const loadFontPageStats = async (id: string, signal: AbortSignal) => {
	try {
		return await getFontStats({ id }, { signal });
	} catch (error) {
		if (signal.aborted) {
			throw error;
		}
		return undefined;
	}
};

type FontPageBase = Awaited<ReturnType<typeof loadFontPageBase>>;

const loadFontPageCapabilities = async (
	basePromise: Promise<FontPageBase>,
	signal: AbortSignal,
) => {
	const base = await basePromise;
	const capabilitySource = base.registry.sources.find(
		(source) => source.sha256 === base.registry.previewSource,
	);

	if (!capabilitySource) {
		throw new Response('The font preview source is invalid.', {
			status: 503,
			statusText: 'Service Unavailable',
		});
	}

	const capabilities = await loadRequiredRegistryData(
		getRegistrySourceCapabilities(
			{ sha256: capabilitySource.sha256 },
			{ signal },
		),
		signal,
		'Font character data',
	);
	return {
		capabilitySource,
		capabilities,
	};
};

const loadFontPageLanguages = (signal: AbortSignal) =>
	loadRequiredRegistryData(
		listRegistryLanguages(undefined, { signal }),
		signal,
		'Language data',
	);

const loadFontPageSymbols = async (
	basePromise: Promise<FontPageBase>,
	signal: AbortSignal,
) => {
	const base = await basePromise;
	if (!base.registry.symbols) {
		return undefined;
	}

	return loadOptionalRegistryData(
		getRegistryFamilySymbols({ id: base.metadata.id }, { signal }),
		signal,
		'Font symbol catalog',
	);
};

export {
	loadFontPageBase,
	loadFontPageCapabilities,
	loadFontPageLanguages,
	loadFontPageStats,
	loadFontPageSymbols,
	loadFontUsePage,
};
