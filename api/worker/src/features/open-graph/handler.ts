import { packageCategory } from '@fontsource-utils/formats/package-metadata';
import type { PackageOutputManifest } from '@fontsource-utils/formats/package-output';
import {
	type PublishedPackages,
	packageAxes,
} from '@fontsource-utils/formats/published-packages';
import {
	type RegistryFamilyDetail,
	RegistryFamilyDetailSchema,
} from '@fontsource-utils/formats/views';
import { logger } from '@fontsource-utils/telemetry/logger';
import type { Context } from 'hono';
import wasmModule, { init as initWasm, Renderer } from 'takumi-js/wasm';

import logoSvg from '../../../../../website/public/logo.svg?raw';
import { getPublicFilename } from '../../../../shared/font-files.ts';
import { toResponseBody } from '../../../../shared/response.ts';
import { fetchPackageAssetBytes } from '../../../../shared/upstream.ts';
import type { AppEnv } from '../../env.ts';
import { notFound } from '../../utils/errors.ts';
import { fetchPackageOutput } from '../metadata/packages/output.ts';
import { getPublishedPackages } from '../metadata/store.ts';
import { readRegistryView } from '../registry/views.ts';
import type { OpenGraphMetadata } from './font-presentation.ts';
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
	registry: RegistryFamilyDetail,
	versions: PublishedPackages[string],
	manifest?: PackageOutputManifest | null,
): Promise<Uint8Array | undefined> => {
	const { id } = registry;
	const version = versions.static ?? versions.variable;
	if (!version || !manifest) {
		return;
	}
	const variable = !versions.static;

	const { faces, entrypoints } = manifest;
	const root = entrypoints['index.css'].map((index) => faces[index]);
	const face =
		root.find(
			(entry) => entry.subset === (registry.previewSubset ?? 'latin'),
		) ?? root[0];
	const file = getPublicFilename(id, face.sources[0].filename);
	return fetchPackageAssetBytes(id, version, file, variable);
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
	const weights = new Set(staticOutput?.faces.map((face) => face.weight));
	const axis = variableOutput && packageAxes(variableOutput).wght;
	return {
		family: staticOutput?.family ?? variableOutput?.family ?? registry.id,
		category: packageCategory(registry),
		license: registry.license.id,
		variable: Boolean(versions.variable),
		weightLabel:
			axis && versions.variable
				? `${axis.min}–${axis.max}`
				: weights.size
					? `${weights.size} weight${weights.size > 1 ? 's' : ''}`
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
			await loadPreviewFont(registry, versions, preview),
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
