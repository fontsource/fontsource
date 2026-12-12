import type { MetaFunction } from 'react-router';

import { getCanonicalUrl, ogMeta } from '@/utils/meta';

export const meta: MetaFunction = ({ location }) => [
	...(location.search ? [{ name: 'robots', content: 'noindex, follow' }] : []),
	...ogMeta({
		title: 'Webfont Optimizer — Subset Fonts & WOFF2 | Fontsource',
		description:
			'Subset and compress TTF, OTF, WOFF, and WOFF2 fonts in your browser. Reduce font file size and download WOFF2 files with matching @font-face CSS.',
	}),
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
					name: 'Webfont Optimizer',
					item: getCanonicalUrl('/tools/optimizer'),
				},
			],
		},
	},
];

export default function OptimizerPage() {
	return (
		<>
			<h1>Webfont optimizer</h1>
			<p>
				Choose which characters to keep and get a WOFF2 font with matching CSS.
			</p>
		</>
	);
}
