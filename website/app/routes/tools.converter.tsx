import type { MetaFunction } from 'react-router';

import { breadcrumbs, ogMeta } from '@/utils/meta';

export const meta: MetaFunction = () => [
	...ogMeta({
		title: 'Free Font Converter — TTF & OTF to WOFF2 or WOFF | Fontsource',
		description:
			'Convert TTF to WOFF2, compress OTF files for the web, or recover TTF from compatible WOFF and WOFF2 files. Convert multiple fonts locally, without uploading them.',
	}),
	breadcrumbs(
		{ name: 'Font Tools', path: '/tools' },
		{ name: 'Font Converter', path: '/tools/converter' },
	),
];

export default function ConverterPage() {
	return (
		<>
			<h1>Free online font converter</h1>
			<p>
				Convert TTF or OTF to WOFF2 and WOFF for the web, or turn compatible web
				fonts back into TTF files.
			</p>
		</>
	);
}
