import {
	type GetPackageOutputResponse,
	type GetPreparedArtifactResponse,
	getFamily,
	getFamilySymbols,
	getFontStats,
	getPackageOutput,
	getSourceCapabilities,
	listFonts,
	listLanguages,
} from '@fontsource-utils/api';
import {
	describePackage,
	type PackageMetadata,
} from '@fontsource-utils/formats/package-metadata';
import { packageAxes } from '@fontsource-utils/formats/published-packages';
import { publicFamily } from '@fontsource-utils/formats/views';

import { apiOptions } from '@/utils/api.server';
import { fontPackageName, packageStylesheet } from '@/utils/cdn';
import { loadFamilyVersions } from '@/utils/family-sources.server';
import { type FontManifest, installationManifest } from '@/utils/font-package';
import {
	loadOptionalRegistryData,
	loadRequiredRegistryData,
} from '@/utils/registry-request.server';
import axisRegistry from '../../../registry/data/axes.json' with {
	type: 'json',
};
import taxonomy from '../../../registry/data/taxonomy.json' with {
	type: 'json',
};
import { tagLabel } from './font-labels';
import {
	getDefaultRegistryPreviewSource,
	withColorPreview,
	withLatinPreview,
} from './font-preview';
import { getFontDisplayName } from './font-summary';
import { getFontSummary } from './font-summary.server';
import { loadPreparedPreview } from './prepared-preview.server';
import { getRegistryContent, type RegistryFamily } from './registry';

const presentOutput = (
	output: {
		metadata: PackageMetadata | GetPreparedArtifactResponse['metadata'];
		manifest: GetPackageOutputResponse['manifest'];
	},
	kind: 'static' | 'variable',
	version: string,
	variableAvailable: boolean,
) => {
	const family = output.metadata;
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: OpenAPI renders template-literal font styles as string; API validates this schema.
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

// Request current editorial data alongside the pinned build. Get Font
// and published fallbacks require this record; prepared previews don't.
const loadReleases = async (id: string, signal: AbortSignal) => {
	const versions = await loadFamilyVersions(id, signal);
	if (!versions) {
		throw new Response('Font not found', { status: 404 });
	}
	const options = apiOptions(signal);
	const registry = loadRequiredRegistryData(
		getFamily({ id }, options),
		signal,
		'Font registry record',
	);
	const loadPackage = async (kind: keyof typeof versions, version: string) => {
		try {
			const output = await getPackageOutput({ id, kind, version }, options);
			return presentOutput(output, kind, version, Boolean(versions.variable));
		} catch (error) {
			// Keep the registry's public 404/503 when both requests fail.
			await registry;
			throw error;
		}
	};
	return { versions, registry, loadPackage };
};

const loadFontUsePage = async (id: string, signal: AbortSignal) => {
	const { versions, registry, loadPackage } = await loadReleases(id, signal);
	// Releases need not share a version.
	const install = async (kind: keyof typeof versions) => {
		const version = versions[kind];
		if (!version) {
			return;
		}
		const { metadata, manifest } = await loadPackage(kind, version);
		return { version, metadata, manifest: installationManifest(manifest) };
	};
	const [family, staticPackage, variablePackage] = await Promise.all([
		registry,
		install('static'),
		install('variable'),
	]);
	const selected = variablePackage ?? staticPackage;
	if (!selected) {
		throw new Response('Font not found', { status: 404 });
	}
	return {
		metadata: selected.metadata,
		displayName: getFontDisplayName(selected.metadata, family),
		registry: pageRegistry(family),
		packages: { static: staticPackage, variable: variablePackage },
	};
};

type FontPageView = 'preview' | 'about' | 'glyphs';

// The website presents the completed build. Only the install page needs the npm payloads.
const loadFontPageBase = async (
	id: string,
	signal: AbortSignal,
	view: FontPageView,
) => {
	const {
		versions,
		registry: registryRequest,
		loadPackage,
	} = await loadReleases(id, signal);
	const latest = registryRequest.catch(() => undefined);
	const kind = versions.variable ? 'variable' : 'static';
	const version = versions[kind];
	if (!version) {
		throw new Response('Font not found', { status: 404 });
	}
	const { prepared } = await loadPreparedPreview(id, kind, signal);
	if (!prepared) {
		// Unlike Get Font, previews need only the preferred release.
		const [registry, { metadata, variable }] = await Promise.all([
			registryRequest,
			loadPackage(kind, version),
		]);
		return {
			page: {
				metadata,
				variable,
				displayName: getFontDisplayName(metadata, registry),
				registry,
				previewStylesheet: packageStylesheet(
					fontPackageName(id, Boolean(variable)),
					version,
				),
			},
			latest: undefined,
		};
	}
	const { metadata, variable } = presentOutput(
		prepared.output,
		kind,
		version,
		Boolean(versions.variable),
	);
	const registry = withColorPreview(
		publicFamily(prepared.output.metadata),
		prepared.output.manifest.faces,
		prepared.href,
		prepared.output.outlinePreviews,
	);
	const page = {
		metadata,
		variable,
		displayName: getFontDisplayName(metadata, prepared.output.metadata),
		registry:
			view !== 'glyphs' && variable
				? withLatinPreview(
						registry,
						prepared.output.manifest.faces,
						prepared.href,
					)
				: registry,
		previewStylesheet: prepared.href,
	};
	return { page, latest };
};

// Only retired previews need this lookup. Never let optional specimens hide the original.
async function loadReplacementPreviews(
	deprecation: RegistryFamily['deprecation'],
	signal: AbortSignal,
) {
	if (!deprecation?.retired || !deprecation.replacements.length) {
		return;
	}
	const { replacements } = deprecation;
	try {
		const fonts = await listFonts(
			{ id: replacements.map(({ id }) => id).join(',') },
			apiOptions(signal),
		);
		return replacements.flatMap(({ id, family: displayName }) => {
			const font = fonts.find((candidate) => candidate.id === id);
			if (!font) {
				return [];
			}
			return [
				{ id, family: font.family, displayName, variable: font.variable },
			];
		});
	} catch (error) {
		if (signal.aborted) {
			throw error;
		}
		return undefined;
	}
}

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

// Only About renders the editorial copy, and it sends rendered markup.
export function pageRegistry({
	content: _content,
	...registry
}: RegistryFamily) {
	return registry;
}

// Use the bundled taxonomy for related links so the preview never waits on another request.
// Omit newer registry entries until we have their labels.
export const getFamilyStyles = ({
	classifications,
	tags,
}: Pick<RegistryFamily, 'classifications' | 'tags'>) => [
	...classifications.flatMap((id) => {
		const label = taxonomy.classifications[id]?.label;
		return label ? [{ path: `/categories/${id}`, label }] : [];
	}),
	...tags
		.flatMap((id) => {
			const label = tagLabel(taxonomy, id);
			return label ? [{ path: `/tags/${id}`, label }] : [];
		})
		.slice(0, 3),
];

export const getFontPageSummary = ({
	displayName,
	metadata,
	registry,
}: FontPageBase['page']) =>
	getFontSummary(
		{ family: displayName, category: metadata.category },
		getRegistryContent(registry)?.description,
		registry.designer,
	);

const loadFontPageCapabilities = async (
	registry: RegistryFamily,
	signal: AbortSignal,
) => {
	const capabilitySource = getDefaultRegistryPreviewSource(registry);
	if (!capabilitySource) {
		throw new Response('The font preview source is invalid.', {
			status: 503,
			statusText: 'Service Unavailable',
		});
	}

	const capabilities = await loadRequiredRegistryData(
		getSourceCapabilities(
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
		listLanguages(apiOptions(signal)),
		signal,
		'Language data',
	);

const loadFontPage = async (
	id: string,
	signal: AbortSignal,
	view: FontPageView,
) => {
	const { page, latest } = await loadFontPageBase(id, signal, view);
	const { registry } = page;
	const [current, source, symbols, replacementPreviews] = await Promise.all([
		latest,
		loadFontPageCapabilities(registry, signal),
		view !== 'about' && registry.symbols
			? loadOptionalRegistryData(
					getFamilySymbols({ id }, apiOptions(signal)),
					signal,
					'Font symbol catalog',
				)
			: undefined,
		view === 'preview'
			? Promise.resolve(latest).then((current) =>
					loadReplacementPreviews((current ?? registry).deprecation, signal),
				)
			: undefined,
	]);
	signal.throwIfAborted();
	// Pin the preview assets, but use current status, editorial content and collection links.
	if (current) {
		const { content, status, replacedBy, deprecation, classifications, tags } =
			current;
		page.registry = {
			...registry,
			content,
			status,
			replacedBy,
			deprecation,
			classifications,
			tags,
		};
	}
	return { page, ...source, symbols, replacementPreviews };
};

export {
	loadFontPage,
	loadFontPageLanguages,
	loadFontPageStats,
	loadFontUsePage,
};
