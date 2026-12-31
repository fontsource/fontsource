import { listAxes } from '@fontsource-utils/api';
import type { LoaderFunctionArgs, MetaFunction } from 'react-router';
import { data, useLoaderData } from 'react-router';
import invariant from 'tiny-invariant';

import { FamilyPageShell } from '@/components/font-page/FamilyPageShell';
import { FamilyPreview } from '@/components/font-page/FamilyPreview';
import { apiOptions } from '@/utils/api.server';
import { cacheHeaders } from '@/utils/cache';
import {
	getFamilyStyles,
	getFontPageSummary,
	loadFontPageBase,
	loadFontPageCapabilities,
	loadFontPageLanguages,
	loadFontPageSymbols,
	loadFontPageWithContent,
} from '@/utils/font-page.server';
import { getFamilySubsetText } from '@/utils/language/catalog-text';
import { previewLanguagePayload } from '@/utils/language/payload.server';
import { getFontOpenGraphImage, ogMeta } from '@/utils/meta';
import { loadRequiredRegistryData } from '@/utils/registry-request.server';

export const loader = async ({ params, request }: LoaderFunctionArgs) => {
	const { id } = params;
	invariant(id, 'Missing font ID!');
	const basePromise = loadFontPageBase(id, request.signal, 'specimen');
	const options = apiOptions(request.signal);
	const [base, languages, axesResult, capabilitiesResult, symbols] =
		await Promise.all([
			loadFontPageWithContent(basePromise, request.signal),
			loadFontPageLanguages(request.signal),
			loadRequiredRegistryData(
				listAxes(options),
				request.signal,
				'Variable axis data',
			),
			loadFontPageCapabilities(basePromise, request.signal),
			loadFontPageSymbols(basePromise, request.signal),
		]);

	const axisTags = new Set([
		...Object.keys(base.variable?.axes ?? {}),
		...base.registry.sources.flatMap((source) =>
			source.type === 'variable' ? source.axes.map((axis) => axis.tag) : [],
		),
	]);

	return data(
		{
			...base,
			fontSummary: getFontPageSummary(base),
			styles: getFamilyStyles(base.registry),
			// Coverage can change with the active source, but the family only
			// needs one fallback from the catalog of script samples.
			subsetText: getFamilySubsetText(base.registry, base.metadata.defSubset),
			...previewLanguagePayload(
				languages,
				base.registry,
				capabilitiesResult.capabilities,
			),
			axisRegistry: Object.fromEntries(
				Object.entries(axesResult).filter(([tag]) => axisTags.has(tag)),
			),
			capabilities: capabilitiesResult.capabilities,
			capabilitySource: capabilitiesResult.capabilitySource,
			symbolNames: symbols?.map((symbol) => symbol.name),
		},
		{ headers: cacheHeaders.short },
	);
};

export const meta: MetaFunction<typeof loader> = ({ loaderData }) => {
	const family = loaderData?.displayName;
	const title = family
		? `${family} Font — Free Download & Preview | Fontsource`
		: 'Fontsource';

	const description = loaderData?.metadata
		? `${loaderData.fontSummary} Preview ${loaderData.metadata.variable ? 'variable styles' : 'your text'} and download free desktop and web fonts.`
		: undefined;
	const image = loaderData?.metadata
		? getFontOpenGraphImage(loaderData.metadata)
		: undefined;
	return ogMeta({
		noindex: loaderData?.registry.deprecation?.retired,
		title,
		description,
		image,
	});
};

export default function Font() {
	const preview = useLoaderData<typeof loader>();
	const { metadata, registry } = preview;

	return (
		<FamilyPageShell
			metadata={metadata}
			registry={registry}
			tabsValue="preview"
		>
			<FamilyPreview
				key={metadata.id}
				summary={preview.fontSummary}
				{...preview}
			/>
		</FamilyPageShell>
	);
}
