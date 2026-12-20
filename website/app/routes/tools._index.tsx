import { Link, type MetaFunction } from 'react-router';

import { ogMeta } from '@/utils/meta';

export const meta: MetaFunction = () =>
	ogMeta({
		title:
			'Font Tools — Online Font Viewer, Converter & Optimizer | Fontsource',
		description:
			'Preview TTF, OTF, WOFF and WOFF2 fonts without installing them. Inspect glyphs, convert files or build smaller webfonts with CSS in your browser.',
	});

export default function ToolsIndexPage() {
	return (
		<>
			<h1>Font tools</h1>
			<p>
				Preview glyphs, <Link to="/tools/converter">convert a font</Link> or{' '}
				<Link to="/tools/optimizer">optimize it for the web</Link>.
			</p>
		</>
	);
}
