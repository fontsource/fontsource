import { Container } from '@mantine/core';
import {
	type LoaderFunctionArgs,
	Outlet,
	useLoaderData,
	useMatch,
} from 'react-router';

import { loadCatalogFont } from '@/features/font-tools/catalog.server';
import { FontWorkbench } from '@/features/font-tools/FontWorkbench';
import classes from '@/styles/global.module.css';

export const loader = ({ request, url }: LoaderFunctionArgs) =>
	loadCatalogFont(url, request.signal);

export default function ToolsLayout() {
	const initial = useLoaderData<typeof loader>();
	const converter = useMatch('/tools/converter');
	const optimizer = useMatch('/tools/optimizer');
	// The children supply entry copy and metadata. Keep one editor and export
	// job mounted when navigating between tools.
	return (
		<Container className={classes.container}>
			<FontWorkbench
				initialPreset={
					converter ? 'converter' : optimizer ? 'optimizer' : undefined
				}
				initial={initial}
			>
				<Outlet />
			</FontWorkbench>
		</Container>
	);
}
