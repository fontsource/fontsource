import {
	data,
	type HeadersFunction,
	type LoaderFunctionArgs,
	type MetaFunction,
	redirect,
	useLoaderData,
	useLocation,
} from 'react-router';
import invariant from 'tiny-invariant';

import {
	canShowPairings,
	FamilyPageShell,
} from '@/components/font-page/FamilyPageShell';
import { cacheHeaders } from '@/utils/cache';
import { loadPairingFamily, pageRegistry } from '@/utils/font-page.server';
import { previewSessionKey, readPreview } from '@/utils/preview-handoff';
import { preferredSample } from './language.server';
import { pairingPage } from './page.server';
import RecommendationPanel from './RecommendationPanel';
import s from './Recommendations.module.css';

// This preview depends on Accept-Language. Do not cache another visitor’s sample.
export const headers: HeadersFunction = () => cacheHeaders.noStore;

export const loader = async ({ params, request }: LoaderFunctionArgs) => {
	const { id } = params;
	invariant(id, 'Missing font ID!');
	const base = await loadPairingFamily(id, request.signal);
	const { metadata } = base;
	const registry = pageRegistry(base.registry);
	if (!canShowPairings(registry)) {
		throw redirect(`/fonts/${encodeURIComponent(id)}`);
	}
	const preferred = preferredSample(
		request.headers.get('Accept-Language'),
		registry.languages,
	);
	const page = await pairingPage(id, preferred, request.signal);
	return data(
		{ metadata, registry, page, preferred },
		{ headers: cacheHeaders.noStore },
	);
};

export const meta: MetaFunction<typeof loader> = ({ loaderData }) => [
	{
		title: loaderData
			? `${loaderData.metadata.family} Font Pairings | Fontsource`
			: 'Font Pairings | Fontsource',
	},
	{ name: 'robots', content: 'noindex' },
];

export default function FamilyPairings() {
	const { metadata, registry, page, preferred } =
		useLoaderData<typeof loader>();
	const location = useLocation();
	const draft = readPreview(previewSessionKey(location), metadata.id);
	const editor = draft?.editor;
	const typography = editor?.typographyByMode[editor.mode];
	return (
		<FamilyPageShell
			metadata={metadata}
			registry={registry}
			tabsValue="pairings"
		>
			<section aria-label="Font pairings" className={s.tab}>
				<RecommendationPanel
					key={location.key}
					page={page}
					id={metadata.id}
					previewRole={
						editor?.mode === 'paragraph'
							? 'body'
							: editor?.mode === 'headline' && editor.modeSelected
								? 'heading'
								: undefined
					}
					weight={typography?.weightSelected ? typography.weight : undefined}
					preferred={preferred}
					italic={typography?.italic || undefined}
					language={editor?.selectedLanguageId || undefined}
					preview={editor?.customText ?? undefined}
				/>
			</section>
		</FamilyPageShell>
	);
}
