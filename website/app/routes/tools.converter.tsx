import type { MetaFunction } from 'react-router';

import { getCanonicalUrl, ogMeta } from '@/utils/meta';

export const meta: MetaFunction = () => {
	const title = 'Font Converter — TTF, OTF, WOFF & WOFF2 | Fontsource';
	const description =
		'Convert TTF or OTF to WOFF2 and WOFF, or create TTF files from compatible fonts. Free in your browser, with no uploads.';

	return [
		...ogMeta({ title, description }),
		{
			'script:ld+json': {
				'@context': 'https://schema.org',
				'@type': 'BreadcrumbList',
				itemListElement: [
					{
						'@type': 'ListItem',
						position: 1,
						name: 'Font Tools',
						item: getCanonicalUrl('/tools'),
					},
					{
						'@type': 'ListItem',
						position: 2,
						name: 'Font Converter',
						item: getCanonicalUrl('/tools/converter'),
					},
				],
			},
		},
	];
};

export default function ConverterPage() {
	return (
		<>
			<h1>Font converter</h1>
			<p>
				Convert fonts to WOFF2 or WOFF for the web. Compatible fonts can also be
				converted to TTF for desktop apps.
			</p>
		</>
	);
}
