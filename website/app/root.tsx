import '@/styles/base';
import ibmLatinURL from '@fontsource-variable/ibm-plex-sans/files/ibm-plex-sans-latin-wght-normal.woff2?url';
import sourceCodeProLatinURL from '@fontsource-variable/source-code-pro/files/source-code-pro-latin-wght-normal.woff2?url';
import {
	ColorSchemeScript,
	MantineProvider,
	mantineHtmlProps,
} from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { ReactRouterProvider } from 'fumadocs-core/framework/react-router';
import type {
	HeadersFunction,
	LinksFunction,
	MetaFunction,
} from 'react-router';
import {
	Links,
	Meta,
	Outlet,
	Scripts,
	ScrollRestoration,
	useLocation,
} from 'react-router';

import { ErrorBoundary as ErrorBoundaryComponent } from '@/components/ErrorBoundary';
import { AppShell } from '@/components/layout/AppShell';
import { CollectionsProvider } from '@/features/collections/CollectionsProvider';
import { CurrentProjectProvider } from '@/features/projects/CurrentProjectProvider';
import notificationClasses from '@/styles/notifications.module.css';
import { theme } from '@/styles/theme';
import { cacheHeaders } from '@/utils/cache';
import { getCanonicalUrl, ogMeta } from '@/utils/meta';

export const meta: MetaFunction = () => {
	return ogMeta({});
};

export const headers: HeadersFunction = ({ errorHeaders }) =>
	errorHeaders ?? cacheHeaders.document;

export const links: LinksFunction = () => [
	{
		rel: 'preconnect',
		href: 'https://cdn.jsdelivr.net/',
	},
	{
		rel: 'preload',
		as: 'font',
		type: 'font/woff2',
		crossOrigin: 'anonymous',
		href: ibmLatinURL,
	},
	{
		rel: 'preload',
		as: 'font',
		type: 'font/woff2',
		crossOrigin: 'anonymous',
		href: sourceCodeProLatinURL,
	},
	{
		rel: 'apple-touch-icon',
		sizes: '180x180',
		href: '/apple-touch-icon.png',
	},
	{
		rel: 'icon',
		type: 'image/png',
		sizes: '32x32',
		href: '/favicon-32x32.png',
	},
	{
		rel: 'icon',
		type: 'image/png',
		sizes: '16x16',
		href: '/favicon-16x16.png',
	},
	{
		rel: 'icon',
		href: '/favicon.ico',
	},
	{
		rel: 'manifest',
		href: '/site.webmanifest',
	},
	{
		rel: 'search',
		type: 'application/opensearchdescription+xml',
		title: 'Fontsource',
		href: '/opensearch.xml',
	},
];

interface LayoutProps {
	children: React.ReactNode;
}

export const Layout = ({ children }: LayoutProps) => {
	const { pathname } = useLocation();
	const canonical = getCanonicalUrl(pathname);

	return (
		<html lang="en" {...mantineHtmlProps}>
			<head>
				<meta charSet="utf-8" />
				<meta name="viewport" content="width=device-width,initial-scale=1" />
				<link rel="canonical" href={canonical} />
				<meta property="og:url" content={canonical} />
				<Meta />
				<Links />
				<ColorSchemeScript
					defaultColorScheme="light"
					suppressHydrationWarning
				/>
			</head>
			<body>
				<MantineProvider theme={theme}>
					<ReactRouterProvider>
						<Notifications
							position="bottom-right"
							containerWidth={520}
							zIndex={1000}
							transitionDuration={0}
							allowDragDismiss={false}
							allowScrollDismiss={false}
							classNames={{ root: notificationClasses.container }}
						/>
						<CollectionsProvider>
							<CurrentProjectProvider>
								<AppShell>{children}</AppShell>
							</CurrentProjectProvider>
						</CollectionsProvider>
					</ReactRouterProvider>
					<ScrollRestoration />
					<Scripts />
				</MantineProvider>
			</body>
		</html>
	);
};

export default function App() {
	return <Outlet />;
}

export function ErrorBoundary() {
	return <ErrorBoundaryComponent />;
}
