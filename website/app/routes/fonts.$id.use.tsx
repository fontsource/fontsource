import sourceCodeProLatinURL from '@fontsource-variable/source-code-pro/files/source-code-pro-latin-wght-normal.woff2?url';
import type {
	LinksFunction,
	LoaderFunctionArgs,
	MetaFunction,
	ShouldRevalidateFunctionArgs,
} from 'react-router';
import { data, useLoaderData } from 'react-router';
import invariant from 'tiny-invariant';

import { FamilyPageShell } from '@/components/font-page/FamilyPageShell';
import { FamilyUse } from '@/components/font-page/FamilyUse';
import { cacheHeaders } from '@/utils/cache';
import { loadFontUsePage } from '@/utils/font-page.server';
import { getFontOpenGraphImage, ogMeta } from '@/utils/meta';

export const links: LinksFunction = () => [
	{
		rel: 'preload',
		as: 'font',
		type: 'font/woff2',
		crossOrigin: 'anonymous',
		href: sourceCodeProLatinURL,
	},
];

export const loader = async ({ params, request }: LoaderFunctionArgs) => {
	const { id } = params;
	invariant(id, 'Missing font ID!');
	return data(await loadFontUsePage(id, request.signal), {
		headers: cacheHeaders.short,
	});
};

export const shouldRevalidate = ({
	currentUrl,
	nextUrl,
	formMethod,
	defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs) => {
	const isSearchOnlyNavigation =
		!formMethod &&
		currentUrl.pathname === nextUrl.pathname &&
		currentUrl.search !== nextUrl.search;

	return isSearchOnlyNavigation ? false : defaultShouldRevalidate;
};

export const meta: MetaFunction<typeof loader> = ({ loaderData }) => {
	const family = loaderData?.displayName;
	return ogMeta({
		noindex: loaderData?.registry.deprecation?.retired,
		title: family ? `Download ${family} Font | Fontsource` : undefined,
		description: family
			? `Download ${family} font files with CSS. Self-host with npm packages, or use a CDN.`
			: undefined,
		image: loaderData?.metadata
			? getFontOpenGraphImage(loaderData.metadata)
			: undefined,
	});
};

export default function UsePage() {
	const { metadata, packages, registry } = useLoaderData<typeof loader>();

	return (
		<FamilyPageShell metadata={metadata} registry={registry} tabsValue="use">
			<FamilyUse key={metadata.id} packages={packages} registry={registry} />
		</FamilyPageShell>
	);
}
