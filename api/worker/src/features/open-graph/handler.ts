import type { Context } from 'hono';
import wasmModule, { init as initWasm, Renderer } from 'takumi-js/wasm';

import {
	type RegistryFamilyDetail,
	RegistryFamilyDetailSchema,
} from '../../../../../registry/views.ts';
import logoSvg from '../../../../../website/public/logo.svg?raw';
import type { SourceFontMetadata } from '../../../../shared/catalog.ts';
import { logger } from '../../../../shared/logger.ts';
import { toResponseBody } from '../../../../shared/response.ts';
import { fetchPackageAssetBytes } from '../../../../shared/upstream.ts';
import type { AppEnv } from '../../env.ts';
import { notFound } from '../../utils/errors.ts';
import { getFontById } from '../metadata/store.ts';
import { readRegistryView } from '../registry/handler.ts';
import { getOpenGraphPreviewSubset } from './font-presentation.ts';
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
	metadata: SourceFontMetadata,
	registry: RegistryFamilyDetail,
): Promise<Uint8Array> => {
	const style = metadata.styles.includes('normal')
		? 'normal'
		: (metadata.styles[0] ?? 'normal');
	const weight = metadata.weights.includes(400)
		? 400
		: (metadata.weights[0] ?? 400);
	const file = `${getOpenGraphPreviewSubset(metadata, registry)}-${weight}-${style}.woff2`;
	return fetchPackageAssetBytes(metadata.id, 'latest', file);
};

const renderImage = async (
	metadata: SourceFontMetadata,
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

export const getFontOpenGraphImage = async (
	c: Context<AppEnv>,
	id: string,
): Promise<Response> => {
	const metadata = await getFontById(c, id);
	if (!metadata) {
		throw notFound(`Not Found. Font "${id}" does not exist.`);
	}
	const registry = await readRegistryView(
		c,
		`families/${id}.json`,
		RegistryFamilyDetailSchema,
		'Not Found. Registry family does not exist.',
	);

	let image: Uint8Array<ArrayBufferLike>;
	try {
		image = await renderImage(
			metadata,
			registry,
			await loadPreviewFont(metadata, registry),
		);
	} catch (error) {
		logger.error(
			{ err: error, fontId: id },
			'Falling back while rendering a font Open Graph image',
		);
		image = await renderImage(metadata, registry, undefined);
	}

	const headers = new Headers({
		'Content-Type': 'image/png',
	});
	const lastModified = Date.parse(metadata.lastModified);
	if (!Number.isNaN(lastModified)) {
		headers.set('Last-Modified', new Date(lastModified).toUTCString());
	}

	return new Response(toResponseBody(image), { headers });
};
