import type { TOCItemType } from 'fumadocs-core/toc';
import type {
	ClientLoaderFunctionArgs,
	LoaderFunctionArgs,
	MetaFunction,
} from 'react-router';
import { data, redirect, redirectDocument, useLoaderData } from 'react-router';
import Balancer, { Provider as BalancerProvider } from 'react-wrap-balancer';

import { Breadcrumbs } from '@/components/docs/Breadcrumbs';
import classes from '@/components/docs/Page.module.css';
import { PageActions } from '@/components/docs/PageActions';
import { Pager } from '@/components/docs/Pager';
import { Toc } from '@/components/docs/Toc';
import { cacheHeaders } from '@/utils/cache';
import { docsClient } from '@/utils/docs/collection';
import type { Breadcrumb, Pager as PagerData } from '@/utils/docs/navigation';
import { getBreadcrumbs, getPager } from '@/utils/docs/navigation';
import { apiGuideRedirects, source } from '@/utils/docs/source.server';
import { mdxComponents } from '@/utils/mdx/getMdxComponent';
import { ogMeta } from '@/utils/meta';

interface FrontMatter {
	title: string;
	description?: string;
}

interface LoaderData {
	path: string;
	markdownUrl: string;
	editUrl: string;
	frontmatter: FrontMatter;
	toc: TOCItemType[];
	pager: PagerData;
	breadcrumbs: Breadcrumb[];
}

const sectionRedirects: Record<string, string> = {
	'getting-started': '/docs/getting-started/introduction',
	api: '/docs/api/introduction',
};

const permanentRedirects: Record<string, string> = {
	'guides/laravel': 'https://laravel.com/docs/13.x/vite#font-providers',
	'guides/nuxt': 'https://fonts.nuxt.com/get-started/providers#npm',
	'guides/vuetify':
		'https://vuetifyjs.com/en/getting-started/installation/#fonts',
};

const getContent = (path: string) => {
	const page = docsClient.getPage(path);
	if (!page) {
		throw new Error(`Unknown docs page: ${path}`);
	}
	return page;
};

const editUrl = (path: string) =>
	path.startsWith('api/reference/')
		? 'https://github.com/fontsource/fontsource/tree/main/api/worker/src/routes'
		: `https://github.com/fontsource/fontsource/edit/main/website/docs/${path}`;

export const loader = async ({ params }: LoaderFunctionArgs) => {
	const route = params['*']?.replace(/\/$/, '');
	if (!route) {
		throw new Response('Not found', { status: 404 });
	}

	const permanentRedirectTo =
		apiGuideRedirects.get(route) ?? permanentRedirects[route];
	if (permanentRedirectTo) {
		return redirect(permanentRedirectTo, {
			status: 301,
			headers: cacheHeaders.stable,
		});
	}

	const redirectTo = sectionRedirects[route];
	if (redirectTo) {
		return redirect(redirectTo, {
			status: 302,
			headers: cacheHeaders.stable,
		});
	}

	let page: ReturnType<typeof source.getPage>;
	try {
		page = source.getPage(route.split('/').filter(Boolean));
	} catch (error) {
		if (!(error instanceof URIError)) {
			throw error;
		}
		throw new Response('Not found', { status: 404 });
	}

	if (!page) {
		throw new Response('Not found', { status: 404 });
	}

	const { toc } = await getContent(page.path).load();
	// Fumadocs renders these headings after MDX extracts the table of contents.
	const isOperation =
		page.path.startsWith('api/reference/') && !page.path.endsWith('/index.mdx');

	return data<LoaderData>(
		{
			path: page.path,
			markdownUrl: `${page.url}.md`,
			editUrl: editUrl(page.path),
			frontmatter: {
				title: page.data.title,
				description: page.data.description,
			},
			toc: isOperation
				? [
						...toc,
						{ title: 'Response Body', url: '#response-body', depth: 2 },
						{ title: 'Examples', url: '#examples', depth: 2 },
					]
				: toc,
			pager: getPager(source.pageTree, page.url),
			breadcrumbs: getBreadcrumbs(source.pageTree, page.url),
		},
		{
			headers: cacheHeaders.short,
		},
	);
};

export const clientLoader = async ({
	params,
	request,
	serverLoader,
}: ClientLoaderFunctionArgs) => {
	// Start the MDX import alongside route data, but let the server resolve
	// redirects, missing pages and any nonstandard file names.
	const route = params['*']?.replace(/\/$/, '');
	const page =
		docsClient.getPage(`${route}.mdx`) ??
		docsClient.getPage(`${route}/index.mdx`);
	// Fumadocs shares the import promise. Only surface a failure when
	// the server confirms this is the page we actually need.
	void page?.preload().catch(() => undefined);
	const loaderData = await serverLoader<LoaderData>();
	try {
		await getContent(loaderData.path).preload();
	} catch (error) {
		// A stale tab may reference JS or CSS from a previous build.
		// Fetch fresh HTML once, never during initial hydration.
		const chunkFailed =
			error instanceof TypeError ||
			(error instanceof Error &&
				error.message.startsWith('Unable to preload CSS'));
		if (
			chunkFailed &&
			new URL(request.url).pathname !== window.location.pathname
		) {
			throw redirectDocument(request.url);
		}
		throw error;
	}
	return loaderData;
};

clientLoader.hydrate = true;

export const meta: MetaFunction<typeof loader> = ({ loaderData }) => {
	const frontmatter = loaderData?.frontmatter;
	const title = frontmatter?.title
		? `${frontmatter.title} | Documentation | Fontsource`
		: 'Documentation | Fontsource';
	const description = frontmatter?.description;

	return ogMeta({ title, description });
};

export default function DocsPage() {
	const loaderData = useLoaderData<typeof loader>() as LoaderData;
	const MDX = getContent(loaderData.path).body;
	const titleId = loaderData.toc
		.find((item) => item.depth === 1 && item.url.startsWith('#'))
		?.url.slice(1);

	return (
		<BalancerProvider>
			<div className={classes.page}>
				<article className={classes.article}>
					<Breadcrumbs items={loaderData.breadcrumbs} />
					<Balancer as="h1" id={titleId} className={classes.title}>
						{loaderData.frontmatter.title}
					</Balancer>
					<PageActions markdownUrl={loaderData.markdownUrl} />
					<MDX components={mdxComponents} />
					<Pager pager={loaderData.pager} />
				</article>
				<Toc toc={loaderData.toc} editUrl={loaderData.editUrl} />
			</div>
		</BalancerProvider>
	);
}
