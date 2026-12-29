import {
	type GetFontResponse,
	type GetPackageOutputResponse,
	type GetRegistryFamilyResponse,
	getFont,
	getFontStats,
	getPackageOutput,
	getRegistryFamily,
	getRegistryFamilySymbols,
	getRegistrySourceCapabilities,
	getVariableFont,
	type ListPublishedPackagesResponse,
	listPublishedPackages,
	listRegistryLanguages,
} from '@fontsource-utils/api';
import {
	describePackage,
	type PackageMetadata,
} from '@fontsource-utils/formats/package-metadata';
import {
	hasPackageManifest,
	packageAxes,
} from '@fontsource-utils/formats/published-packages';
import { redirect } from 'react-router';

import { apiOptions } from '@/utils/api.server';
import { getJsDelivrPackageUrl } from '@/utils/cdn';
import type { FontManifest, FontPackage } from '@/utils/font-package';
import {
	loadOptionalRegistryData,
	loadRequiredRegistryData,
} from '@/utils/registry-request.server';
import axisRegistry from '../../../registry/data/axes.json';
import { withColorPreview } from './font-preview';
import { loadPreparedPreview } from './prepared-preview.server';

const presentOutput = (
	output: {
		metadata: PackageMetadata | GetRegistryFamilyResponse;
		manifest: GetPackageOutputResponse['manifest'];
	},
	kind: 'static' | 'variable',
	version: string,
	variableAvailable: boolean,
): FontPackage => {
	const family = output.metadata;
	// OpenAPI renders template-literal font styles as string; API validates this schema.
	const manifest = output.manifest as FontManifest;
	const faces = manifest.faces;
	const variable =
		kind === 'variable'
			? {
					family: family.family,
					axes: packageAxes(manifest, axisRegistry),
				}
			: undefined;
	const { category, defaultSubset } =
		'category' in family ? family : describePackage(family, manifest);
	return {
		version,
		manifest,
		variable,
		metadata: {
			id: family.id,
			family: family.family,
			category,
			weightRange: variable?.axes.wght
				? `${variable.axes.wght.min}–${variable.axes.wght.max}`
				: undefined,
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
			defSubset: defaultSubset,
			variable: variableAvailable,
			version,
			lastModified: manifest.sourceModified,
			source: 'project' in family ? (family.project?.repository ?? '') : '',
		},
	};
};

const loadVersions = async (id: string, signal: AbortSignal) => {
	const versions = (await listPublishedPackages(apiOptions(signal)))[id];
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
	const options = apiOptions(signal);
	versions ??= await loadVersions(id, signal);
	// A verified legacy package can outlive its source registry entry.
	const loadRegistry = Object.values(versions).some(
		(version) => version && hasPackageManifest(version),
	)
		? loadRequiredRegistryData
		: loadOptionalRegistryData;
	const registryRequest = loadRegistry(
		getRegistryFamily({ id }, options),
		signal,
		'Font registry record',
	);
	const variableAvailable = Boolean(versions.variable);
	let legacyDetail: Promise<GetFontResponse> | undefined;
	const loadPackage = async (
		kind: 'static' | 'variable',
		version?: string,
	): Promise<FontPackage | undefined> => {
		if (!version) {
			return;
		}
		if (!hasPackageManifest(version)) {
			legacyDetail ??= getFont({ id }, options);
			const {
				variants: _variants,
				unicodeRange,
				...metadata
			} = await legacyDetail;
			// Tabs opened before the manifest-only UI still read these loader fields
			// when navigating to Custom CSS. Don't send the full variants inventory.
			const legacy = { subsets: metadata.subsets, unicodeRange };
			const variable =
				kind === 'variable'
					? await loadOptionalRegistryData(
							getVariableFont({ id }, options),
							signal,
							'Variable font axes',
						)
					: undefined;
			return {
				version,
				legacy,
				variable,
				metadata: { ...metadata, version, variable: variableAvailable },
			};
		}
		const output = await getPackageOutput({ id, kind, version }, options);
		return presentOutput(output, kind, version, variableAvailable);
	};
	// Resolve each scope separately: releases need not share a version or generation.
	const packages = Promise.all([
		loadPackage('static', versions.static),
		loadPackage('variable', versions.variable),
	]).catch(async (error) => {
		// Keep the registry's public 404/503 when both requests fail.
		await registryRequest;
		throw error;
	});
	const [registry, [staticPackage, variablePackage]] = await Promise.all([
		registryRequest,
		packages,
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
			`@fontsource${selected === variablePackage ? '-variable' : ''}/${id}`,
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
		const page = await loadFontUsePage(id, signal, versions);
		if (!page.registry) {
			throw redirect(`/fonts/${encodeURIComponent(id)}/use?tab=web`);
		}
		// The variable stylesheet still declares the Variable family without axis details.
		const variable =
			kind === 'variable' && !page.variable
				? { family: page.metadata.family, axes: {} }
				: page.variable;
		return { ...page, variable, registry: page.registry };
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
		registry: withColorPreview(
			prepared.output.metadata,
			prepared.output.manifest.faces,
			prepared.href,
			prepared.output.outlinePreviews,
		),
		previewStylesheet: prepared.href,
	};
};

const loadFontPageStats = async (id: string, signal: AbortSignal) => {
	try {
		return await getFontStats({ id }, apiOptions(signal));
	} catch (error) {
		if (signal.aborted) {
			throw error;
		}
		return undefined;
	}
};

type FontPageBase = Awaited<ReturnType<typeof loadFontPageBase>>;

// Prepared builds omit editorial content. The legacy path already loaded the registry.
const loadFontPageWithContent = async (
	basePromise: Promise<FontPageBase>,
	signal: AbortSignal,
) => {
	const base = await basePromise;
	if ('packages' in base) {
		return base;
	}
	try {
		const { content } = await getRegistryFamily(
			{ id: base.metadata.id },
			apiOptions(signal),
		);
		return { ...base, registry: { ...base.registry, content } };
	} catch (error) {
		if (signal.aborted) {
			throw error;
		}
		return base;
	}
};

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
			apiOptions(signal),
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
		listRegistryLanguages(undefined, apiOptions(signal)),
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
		getRegistryFamilySymbols({ id: base.metadata.id }, apiOptions(signal)),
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
	loadFontPageWithContent,
	loadFontUsePage,
};
