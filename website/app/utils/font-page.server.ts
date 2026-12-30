import {
	type GetPackageOutputResponse,
	type GetRegistryFamilyResponse,
	getFontStats,
	getPackageOutput,
	getRegistryFamily,
	getRegistryFamilySymbols,
	getRegistrySourceCapabilities,
	type ListPublishedPackagesResponse,
	listRegistryLanguages,
} from '@fontsource-utils/api';
import {
	describePackage,
	type PackageMetadata,
} from '@fontsource-utils/formats/package-metadata';
import { packageAxes } from '@fontsource-utils/formats/published-packages';

import { apiOptions } from '@/utils/api.server';
import { fontPackageName, packageStylesheet } from '@/utils/cdn';
import { withFamilyDonation } from '@/utils/family-donations';
import { loadFamilyVersions } from '@/utils/family-sources.server';
import type { FontManifest, FontPackage } from '@/utils/font-package';
import {
	loadOptionalRegistryData,
	loadRequiredRegistryData,
} from '@/utils/registry-request.server';
import axisRegistry from '../../../registry/data/axes.json';
import { withColorPreview } from './font-preview';
import { getFontDisplayName } from './font-summary';
import { getFontSummary } from './font-summary.server';
import { loadPreparedPreview } from './prepared-preview.server';
import { getRegistryContent } from './registry';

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
	const { faces } = manifest;
	const variable =
		kind === 'variable'
			? {
					family: family.family,
					axes: packageAxes(manifest, axisRegistry),
				}
			: undefined;
	const weightAxis = variable?.axes.wght;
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
			weightRange: weightAxis
				? `${weightAxis.min}–${weightAxis.max}`
				: undefined,
			weights: [
				...new Set(
					faces.map((face) =>
						typeof face.weight === 'number'
							? face.weight
							: Number(weightAxis?.default ?? face.weight.split(' ')[0]),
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
	const versions = await loadFamilyVersions(id, signal);
	if (!versions) {
		throw new Response('Font not found', { status: 404 });
	}
	return versions;
};

const loadFontUsePage = async (
	id: string,
	signal: AbortSignal,
	published?: ListPublishedPackagesResponse[string],
) => {
	const options = apiOptions(signal);
	const versions = published ?? (await loadVersions(id, signal));
	const registryRequest = loadRequiredRegistryData(
		getRegistryFamily({ id }, options),
		signal,
		'Font registry record',
	);
	const variableAvailable = Boolean(versions.variable);
	const loadPackage = async (kind: keyof typeof versions) => {
		const version = versions[kind];
		if (!version) {
			return;
		}
		const output = await getPackageOutput({ id, kind, version }, options);
		return presentOutput(output, kind, version, variableAvailable);
	};
	// Resolve each scope separately: releases need not share a version.
	const [registry, staticPackage, variablePackage] = await Promise.all([
		registryRequest,
		loadPackage('static'),
		loadPackage('variable'),
	]).catch(async (error) => {
		// Keep the registry's public 404/503 when both requests fail.
		await registryRequest;
		throw error;
	});
	const selected = variablePackage ?? staticPackage;
	if (!selected) {
		throw new Response('Font not found', { status: 404 });
	}
	return {
		metadata: withFamilyDonation(
			selected.metadata,
			registry.project?.repository,
		),
		displayName: getFontDisplayName(selected.metadata, registry),
		variable: selected.variable,
		registry,
		packages: { static: staticPackage, variable: variablePackage },
		previewStylesheet: packageStylesheet(
			fontPackageName(id, variableAvailable),
			selected.version,
		),
	};
};

// The website presents the completed build. Only the install page needs the npm payloads.
const loadFontPageBase = async (id: string, signal: AbortSignal) => {
	const versions = await loadVersions(id, signal);
	const kind = versions.variable ? 'variable' : 'static';
	const version = versions[kind];
	if (!version) {
		throw new Response('Font not found', { status: 404 });
	}
	const { prepared } = await loadPreparedPreview(id, kind, signal);
	if (!prepared) {
		// A preview needs only the preferred package, not both install options.
		const { packages: _packages, ...page } = await loadFontUsePage(id, signal, {
			[kind]: version,
		});
		return { ...page, prepared: false };
	}
	const { metadata, variable } = presentOutput(
		prepared.output,
		kind,
		version,
		Boolean(versions.variable),
	);
	return {
		metadata: withFamilyDonation(
			metadata,
			prepared.output.metadata.project?.repository,
		),
		variable,
		prepared: true,
		displayName: getFontDisplayName(metadata, prepared.output.metadata),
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

export const getFontPageSummary = ({
	displayName,
	metadata,
	registry,
}: FontPageBase) =>
	getFontSummary(
		{ family: displayName, category: metadata.category },
		getRegistryContent(registry)?.description,
		registry.designer,
	);

// Prepared builds omit editorial content. The package fallback already loaded the registry.
const loadFontPageWithContent = async (
	basePromise: Promise<FontPageBase>,
	signal: AbortSignal,
) => {
	const base = await basePromise;
	if (!base.prepared) {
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
