import { packageCategory } from '@fontsource-utils/registry/package-metadata';
import type { PackageOutputManifest } from '@fontsource-utils/registry/package-output';
import {
	type PublishedPackages,
	packageAxes,
} from '@fontsource-utils/registry/published-packages';
import {
	type RegistryFamilyDetail,
	RegistryFamilyDetailSchema,
} from '@fontsource-utils/registry/views';
import { logger } from '@fontsource-utils/telemetry/logger';
import type { Context } from 'hono';
import wasmModule, { init as initWasm, Renderer } from 'takumi-js/wasm';

import logoSvg from '../../../../../website/public/logo.svg?raw';
import { toResponseBody } from '../../../../shared/response.ts';
import {
	fetchPackageAssetBytes,
	fetchPackageFileList,
} from '../../../../shared/upstream.ts';
import type { AppEnv } from '../../env.ts';
import { notFound } from '../../utils/errors.ts';
import { fetchPackageOutput } from '../metadata/packages/output.ts';
import { getFontById, getPublishedPackages } from '../metadata/store.ts';
import { readRegistryView } from '../registry/views.ts';
import {
	getOpenGraphPreviewSubset,
	type OpenGraphMetadata,
} from './font-presentation.ts';
import {
	createFontOpenGraphNode,
	fitOpenGraphText,
	OPEN_GRAPH_HEIGHT,
	OPEN_GRAPH_LOGO_SRC,
	OPEN_GRAPH_WIDTH,
	PREVIEW_FONT_FAMILY,
} from './template.ts';
import { UI_FONTS } from './ui-font.ts';

const logoData = new TextEncoder().encode(logoSvg);

let rendererInitialization: Promise<void> | undefined;

const initializeRenderer = (): Promise<void> => {
	rendererInitialization ??= initWasm({ module_or_path: wasmModule }).then(
		() => undefined,
	);
	return rendererInitialization;
};

const createRenderer = async (): Promise<Renderer> => {
	await initializeRenderer();
	const renderer = new Renderer();
	try {
		for (const font of UI_FONTS) {
			await renderer.registerFont({
				data: font.data,
				name: font.name,
				weight: font.weight,
			});
		}
		return renderer;
	} catch (error) {
		renderer.free();
		throw error;
	}
};

const loadPreviewFont = async (
	c: Context<AppEnv>,
	registry: RegistryFamilyDetail,
	versions: PublishedPackages[string],
	manifest?: PackageOutputManifest | null,
): Promise<Uint8Array | undefined> => {
	const { id } = registry;
	const version = versions.static ?? versions.variable;
	if (!version || manifest === null) {
		return;
	}
	const variable = !versions.static;
	if (manifest) {
		const { faces, entrypoints } = manifest;
		const root = entrypoints['index.css'].map((index) => faces[index]);
		const face =
			root.find(
				(entry) => entry.subset === (registry.previewSubset ?? 'latin'),
			) ?? root[0];
		const file = face.sources[0].filename.slice(id.length + 1);
		return fetchPackageAssetBytes(id, version, file, variable);
	}
	const metadata = await getFontById(c, id);
	if (!metadata) {
		return;
	}
	const files = await fetchPackageFileList(id, version, variable);
	const subset = getOpenGraphPreviewSubset(metadata, registry);
	const fonts = [...files].filter((file) => file.endsWith('.woff2'));
	const file =
		fonts.find((name) => name === `${subset}-400-normal.woff2`) ??
		fonts.find((name) => name.startsWith(`${subset}-`)) ??
		fonts[0];
	return file ? fetchPackageAssetBytes(id, version, file, variable) : undefined;
};

const renderImage = async (
	metadata: OpenGraphMetadata,
	registry: RegistryFamilyDetail,
	font: Uint8Array | undefined,
): Promise<Uint8Array<ArrayBufferLike>> => {
	const renderer = await createRenderer();
	try {
		if (font) {
			await renderer.registerFont({
				data: font,
				key: 'fontsource-preview',
				name: PREVIEW_FONT_FAMILY,
				style: 'normal',
				weight: 400,
			});
		}

		const hasPreviewFont = Boolean(font);
		const layout = await fitOpenGraphText(
			renderer,
			metadata,
			registry,
			hasPreviewFont,
		);
		return Uint8Array.from(
			await renderer.render(
				createFontOpenGraphNode(metadata, registry, layout, hasPreviewFont),
				{
					width: OPEN_GRAPH_WIDTH,
					height: OPEN_GRAPH_HEIGHT,
					format: 'png',
					images: [
						{
							cache: 'none',
							data: logoData,
							src: OPEN_GRAPH_LOGO_SRC,
						},
					],
				},
			),
		);
	} finally {
		renderer.free();
	}
};

export function openGraphMetadata(
	registry: RegistryFamilyDetail,
	versions: PublishedPackages[string],
	staticOutput?: PackageOutputManifest | null,
	variableOutput?: PackageOutputManifest | null,
): OpenGraphMetadata {
	// undefined means historical or absent; null means an exact manifest failed.
	const legacy = staticOutput === undefined && variableOutput === undefined;
	const weights = new Set(
		(staticOutput?.faces ?? (legacy ? registry.distribution.static : []))?.map(
			(entry) => entry.weight,
		),
	);
	const axis =
		variableOutput === undefined && versions.variable
			? registry.sources
					.flatMap((source) => (source.type === 'variable' ? source.axes : []))
					.find((item) => item.tag === 'wght')
			: variableOutput && packageAxes(variableOutput).wght;
	return {
		family:
			staticOutput?.family ??
			variableOutput?.family ??
			(legacy ? registry.family : registry.id),
		category: packageCategory(registry),
		license: registry.license.id,
		variable: Boolean(versions.variable),
		weightLabel:
			axis && versions.variable
				? `${axis.min}–${axis.max}`
				: weights.size || legacy
					? `${weights.size || 1} weight${weights.size > 1 ? 's' : ''}`
					: undefined,
	};
}

export const getFontOpenGraphImage = async (
	c: Context<AppEnv>,
	id: string,
): Promise<Response> => {
	const versions = (await getPublishedPackages(c))[id];
	if (!versions) {
		throw notFound(`Not Found. Font "${id}" does not exist.`);
	}
	const registry = await readRegistryView(
		c.env.REGISTRY,
		`families/${id}.json`,
		RegistryFamilyDetailSchema,
		'Not Found. Registry family does not exist.',
	);

	let missingManifests = 0;
	const failed = () => {
		missingManifests++;
		return null;
	};
	const [staticOutput, variableOutput] = await Promise.all([
		fetchPackageOutput(c, id, versions.static, false).catch(failed),
		fetchPackageOutput(c, id, versions.variable, true).catch(failed),
	]);
	const preview = versions.static ? staticOutput : variableOutput;
	const metadata = openGraphMetadata(
		registry,
		versions,
		staticOutput,
		variableOutput,
	);
	let fallback = false;
	let image: Uint8Array<ArrayBufferLike>;
	try {
		image = await renderImage(
			metadata,
			registry,
			await loadPreviewFont(c, registry, versions, preview),
		);
	} catch {
		fallback = true;
		image = await renderImage(metadata, registry, undefined);
	}

	if (missingManifests || fallback) {
		logger.warn('Rendered degraded Open Graph image', {
			operation: 'og.render',
			fontId: id,
			missingManifests,
			fallback,
		});
	}
	const headers = new Headers({
		'Content-Type': 'image/png',
	});
	const lastModified = Date.parse(registry.sourceModified);
	if (!Number.isNaN(lastModified)) {
		headers.set('Last-Modified', new Date(lastModified).toUTCString());
	}

	return new Response(toResponseBody(image), { headers });
};
