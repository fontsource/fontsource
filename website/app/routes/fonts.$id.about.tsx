import { getRegistryTaxonomy, listRegistryAxes } from '@fontsource-utils/api';
import type { LoaderFunctionArgs, MetaFunction } from 'react-router';
import { data, useLoaderData } from 'react-router';
import invariant from 'tiny-invariant';

import { FamilyAbout } from '@/components/font-page/FamilyAbout';
import { FamilyPageShell } from '@/components/font-page/FamilyPageShell';
import { apiOptions } from '@/utils/api.server';
import { cacheHeaders } from '@/utils/cache';
import {
	loadFontPageBase,
	loadFontPageCapabilities,
	loadFontPageLanguages,
	loadFontPageStats,
	loadFontPageWithContent,
} from '@/utils/font-page.server';
import { getFontSummary } from '@/utils/font-summary.server';
import { aboutLanguages } from '@/utils/language/payload.server';
import { getFontOpenGraphImage, ogMeta } from '@/utils/meta';
import { getRegistryContent } from '@/utils/registry';
import { loadRequiredRegistryData } from '@/utils/registry-request.server';

const scriptNames = new Intl.DisplayNames('en', { type: 'script' });

const compactNumber = new Intl.NumberFormat('en', {
	notation: 'compact',
	maximumFractionDigits: 2,
});

const exactNumber = new Intl.NumberFormat('en');

export const loader = async ({ params, request }: LoaderFunctionArgs) => {
	const { id } = params;
	invariant(id, 'Missing font ID!');
	const basePromise = loadFontPageBase(id, request.signal);
	const options = apiOptions(request.signal);
	const [
		base,
		languages,
		axesResult,
		taxonomyResult,
		capabilitiesResult,
		stats,
	] = await Promise.all([
		loadFontPageWithContent(basePromise, request.signal),
		loadFontPageLanguages(request.signal),
		loadRequiredRegistryData(
			listRegistryAxes(undefined, options),
			request.signal,
			'Variable axis data',
		),
		loadRequiredRegistryData(
			getRegistryTaxonomy(undefined, options),
			request.signal,
			'Font taxonomy',
		),
		loadFontPageCapabilities(basePromise, request.signal),
		loadFontPageStats(id, request.signal),
	]);
	const familyLanguages = aboutLanguages(languages, base.registry);
	const scripts = new Set(familyLanguages.map(({ script }) => script));
	if (base.registry.primaryScript) {
		scripts.add(base.registry.primaryScript);
	}
	// Intl script names differ across runtimes (for example, "Simplified" vs "Simplified Han").
	const scriptLabels = Object.fromEntries(
		[...scripts].map((script) => [script, scriptNames.of(script) ?? script]),
	);
	// Format once on the server: older Safari versions round compact numbers differently.
	const monthlyUsage = stats
		? [
				{
					provider: 'npm',
					value: stats.total.npmDownloadMonthly,
					unit: 'downloads',
				},
				{
					provider: 'jsDelivr',
					value: stats.total.jsDelivrHitsMonthly,
					unit: 'requests',
				},
			]
				.filter(({ value }) => value > 0)
				.map(({ provider, value, unit }) => ({
					provider,
					compact: compactNumber.format(value),
					exact: exactNumber.format(value),
					unit,
				}))
		: [];
	return data(
		{
			...base,
			fontSummary: getFontSummary(
				base.metadata,
				getRegistryContent(base.registry)?.description,
				base.registry.designer,
			),
			languages: familyLanguages,
			scriptLabels,
			axisRegistry: axesResult,
			taxonomy: taxonomyResult,
			capabilities: capabilitiesResult.capabilities,
			monthlyUsage,
		},
		{ headers: cacheHeaders.short },
	);
};

export const meta: MetaFunction<typeof loader> = ({ loaderData }) =>
	ogMeta({
		title: loaderData?.metadata.family
			? `${loaderData.metadata.family} — Font Details & License | Fontsource`
			: 'About This Font | Fontsource',
		description: loaderData?.metadata.family
			? `${loaderData.fontSummary} Explore its design, language support, and license.`
			: undefined,
		image: loaderData?.metadata
			? getFontOpenGraphImage(loaderData.metadata)
			: undefined,
	});

export default function AboutPage() {
	const {
		metadata,
		previewStylesheet,
		variable,
		registry,
		languages,
		scriptLabels,
		axisRegistry,
		taxonomy,
		capabilities,
		monthlyUsage,
	} = useLoaderData<typeof loader>();

	return (
		<FamilyPageShell metadata={metadata} registry={registry} tabsValue="about">
			<FamilyAbout
				key={metadata.id}
				metadata={metadata}
				previewStylesheet={previewStylesheet}
				variable={variable}
				registry={registry}
				languages={languages}
				scriptLabels={scriptLabels}
				axisRegistry={axisRegistry}
				taxonomy={taxonomy}
				capabilities={capabilities}
				monthlyUsage={monthlyUsage}
			/>
		</FamilyPageShell>
	);
}
