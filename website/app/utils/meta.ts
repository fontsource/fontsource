import type { MetaDescriptor } from 'react-router';

const SITE_ORIGIN = 'https://fontsource.org';
const DEFAULT_TITLE = 'Fontsource — Download & Self-Host Open-Source Fonts';
const DEFAULT_DESCRIPTION =
	'Browse free, open-source and variable fonts. Preview and download font files, or self-host web fonts with npm packages and CSS. CDN links are also available.';
const API_ORIGIN = 'https://api.fontsource.org';

interface OpenGraphImage {
	url: string;
	width: number;
	height: number;
}

const DEFAULT_IMAGE: OpenGraphImage = {
	url: new URL('/og-image.png', SITE_ORIGIN).href,
	width: 1200,
	height: 800,
};

export const getCanonicalUrl = (pathname: string) => {
	const url = new URL(SITE_ORIGIN);
	url.pathname = pathname.replace(/\/+$/, '');
	return url.href;
};

export const breadcrumbs = (
	...pages: { name: string; path: string }[]
): MetaDescriptor => ({
	'script:ld+json': {
		'@context': 'https://schema.org',
		'@type': 'BreadcrumbList',
		itemListElement: pages.map(({ name, path }, index) => ({
			'@type': 'ListItem',
			position: index + 1,
			name,
			item: getCanonicalUrl(path),
		})),
	},
});

interface OGMeta {
	noindex?: boolean;
	title?: string;
	description?: string;
	image?: OpenGraphImage;
}

interface FontOpenGraphMetadata {
	id: string;
	lastModified: string;
}

export const getFontOpenGraphImage = ({
	id,
	lastModified,
}: FontOpenGraphMetadata): OpenGraphImage => {
	const url = new URL(`/og/fonts/${encodeURIComponent(id)}`, API_ORIGIN);
	url.searchParams.set('v', lastModified);

	return {
		url: url.href,
		width: 1200,
		height: 630,
	};
};

export const ogMeta = ({
	title,
	description,
	image = DEFAULT_IMAGE,
	noindex,
}: OGMeta): MetaDescriptor[] => {
	return [
		...(noindex ? [{ name: 'robots', content: 'noindex' }] : []),
		{
			title: title ?? DEFAULT_TITLE,
		},
		{
			name: 'description',
			content: description ?? DEFAULT_DESCRIPTION,
		},
		{
			property: 'og:title',
			content: title ?? DEFAULT_TITLE,
		},
		{
			property: 'og:description',
			content: description ?? DEFAULT_DESCRIPTION,
		},
		{
			property: 'og:type',
			content: 'website',
		},
		{
			property: 'og:site_name',
			content: 'Fontsource',
		},
		{
			property: 'og:image',
			content: image.url,
		},
		{
			property: 'og:image:width',
			content: String(image.width),
		},
		{
			property: 'og:image:height',
			content: String(image.height),
		},
		{
			name: 'twitter:card',
			content: 'summary_large_image',
		},
		{
			name: 'twitter:site',
			content: '@ayuhitoo',
		},
		{
			name: 'twitter:title',
			content: title ?? DEFAULT_TITLE,
		},
		{
			name: 'twitter:description',
			content: description ?? DEFAULT_DESCRIPTION,
		},
		{
			name: 'twitter:image',
			content: image.url,
		},
		{
			'script:ld+json': {
				'@context': 'https://schema.org',
				'@type': 'Organization',
				name: 'Fontsource',
				url: SITE_ORIGIN,
				logo: new URL('/icon.png', SITE_ORIGIN).href,
			},
		},
		{
			'script:ld+json': {
				'@context': 'https://schema.org',
				'@type': 'WebSite',
				url: SITE_ORIGIN,
				name: 'Fontsource',
				description: DEFAULT_DESCRIPTION,
			},
		},
	];
};
