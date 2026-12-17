import sourceCodeProLatinURL from '@fontsource-variable/source-code-pro/files/source-code-pro-latin-wght-normal.woff2?url';
import type {
	LinksFunction,
	LoaderFunctionArgs,
	MetaFunction,
	ShouldRevalidateFunctionArgs,
} from 'react-router';
import { data, redirectDocument, useLoaderData } from 'react-router';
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

export const loader = async ({ params, request, url }: LoaderFunctionArgs) => {
	const { id } = params;
	invariant(id, 'Missing font ID!');
	const base = await loadFontUsePage(id, request.signal);

	// Older tabs require registry, axis and slice data to render the install page.
	// Load the new document instead of letting those clients guess font URLs.
	if (new URL(request.url).pathname.endsWith('.data')) {
		const characters = base.registry?.distribution.characters;
		const sliced = characters?.type === 'subsets' && characters.slicing;
		if (
			!base.registry ||
			(base.packages.variable && !base.variable) ||
			(sliced && Object.values(base.packages).some((pkg) => pkg?.legacy))
		) {
			throw redirectDocument(
				`/fonts/${encodeURIComponent(id)}/use${url.search}`,
			);
		}
	}

	return data(base, { headers: cacheHeaders.short });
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
	const family = loaderData?.metadata.family;
	return ogMeta({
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
