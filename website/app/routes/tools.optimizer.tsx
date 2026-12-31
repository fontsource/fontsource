import type { MetaFunction } from 'react-router';

import { breadcrumbs, ogMeta } from '@/utils/meta';

export const meta: MetaFunction = ({ location }) => [
	...(location.search ? [{ name: 'robots', content: 'noindex, follow' }] : []),
	...ogMeta({
		title: 'Webfont Generator & Optimizer — Subset Fonts to WOFF2 | Fontsource',
		description:
			'Subset and compress TTF, OTF, WOFF, and WOFF2 fonts in your browser. Reduce font file size and download WOFF2 files with matching @font-face CSS.',
	}),
	breadcrumbs(
		{ name: 'Font Tools', path: '/tools' },
		{ name: 'Webfont Optimizer', path: '/tools/optimizer' },
	),
];

export default function OptimizerPage() {
	return (
		<>
			<h1>Webfont optimizer</h1>
			<p>
				Keep the characters you need and generate smaller WOFF2 files with
				matching CSS.
			</p>
		</>
	);
}
