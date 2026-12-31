import {
	data,
	type LoaderFunctionArgs,
	type MetaFunction,
	useLoaderData,
} from 'react-router';

import { CarbonAd } from '@/components/CarbonAd';
import { FontIndex, indexHeading } from '@/features/discovery/FontIndex';
import {
	indexFonts,
	indexLetters,
	indexPath,
} from '@/features/discovery/font-index';
import classes from '@/styles/browse.module.css';
import { cacheHeaders } from '@/utils/cache';
import {
	discoveryNotFound,
	loadPublishedCatalog,
} from '@/utils/discovery.server';
import { breadcrumbs, ogMeta } from '@/utils/meta';

export const loader = async ({ params, request }: LoaderFunctionArgs) => {
	const letter = params.letter ?? '';
	if (!/^(?:[a-z]|other)$/.test(letter)) {
		throw discoveryNotFound();
	}
	const { catalogFamilies } = await loadPublishedCatalog(request.signal);
	const groups = indexFonts(catalogFamilies);
	const fonts = groups.get(letter);
	if (!fonts) {
		throw discoveryNotFound();
	}
	const letters = indexLetters(groups);
	fonts.sort((a, b) => a.name.localeCompare(b.name, 'en'));
	return data({ fonts, letters, letter }, { headers: cacheHeaders.short });
};

export const meta: MetaFunction<typeof loader> = ({ loaderData }) => {
	if (!loaderData) {
		return [];
	}
	const { letter } = loaderData;
	const heading = indexHeading(letter);
	return [
		...ogMeta({
			title: `${heading} | Fontsource`,
			description: `Browse ${heading.toLowerCase()} by name. Preview and download free font families for desktop and web.`,
		}),
		breadcrumbs(
			{ name: 'Browse', path: '/browse' },
			{ name: heading, path: indexPath(letter) },
		),
	];
};

export default function IndexPage() {
	const page = useLoaderData<typeof loader>();
	return (
		<FontIndex
			{...page}
			sponsor={
				page.letter !== 'other' && (
					<CarbonAd
						layout="horizontal"
						slotClassName={classes.headingSponsor}
					/>
				)
			}
		/>
	);
}
