import { asMarkdown } from 'fumadocs-core/server';

import { cacheHeaders } from '../cache';
import { getCanonicalUrl } from '../meta';
import { getPackageManagerCommandBlock } from './packageManagers';
import { apiGuideRedirects, source } from './source.server';

const docsPrefix = '/docs/';
const markdownSuffix = '.md';
const cacheDocsMarkdown = import.meta.env.PROD;

type MarkdownPage = NonNullable<ReturnType<typeof source.getPage>>;

const markdownCache = new Map<string, Promise<string>>();
let allDocsMarkdown: Promise<string> | undefined;

const PackageManagerCode = ({ cmd }: { cmd: string }) => {
	asMarkdown();
	return ['```sh', getPackageManagerCommandBlock(cmd), '```'].join('\n');
};

const renderDocsPageMarkdown = async (page: MarkdownPage) => {
	const content = source.getPage(page.slugs, {
		props: { components: { PackageManagerCode } },
	});
	if (!content) {
		throw new Error(`Unknown docs page: ${page.url}`);
	}
	return (await content.data.getText('processed')).trimStart();
};

const getMarkdownRoute = (pathname: string) => {
	if (!pathname.startsWith(docsPrefix) || !pathname.endsWith(markdownSuffix)) {
		return null;
	}

	return decodeURIComponent(
		pathname.slice(docsPrefix.length, pathname.length - markdownSuffix.length),
	);
};

const renderAllDocsMarkdown = async () => {
	const pages = source.getPages();
	const chunks = await Promise.all(
		pages.map(async (page) => {
			const text = await getDocsPageMarkdown(page);
			return `# ${page.data.title}\n\nSource: ${page.url}\n\n${text}`;
		}),
	);

	return chunks.join('\n\n---\n\n');
};

const getDocsPageMarkdown = (page: MarkdownPage) => {
	if (!cacheDocsMarkdown) {
		return renderDocsPageMarkdown(page);
	}

	let text = markdownCache.get(page.url);
	if (!text) {
		text = renderDocsPageMarkdown(page);
		markdownCache.set(page.url, text);
	}

	return text;
};

export const getAllDocsMarkdown = () => {
	if (!cacheDocsMarkdown) {
		return renderAllDocsMarkdown();
	}

	allDocsMarkdown ??= renderAllDocsMarkdown();
	return allDocsMarkdown;
};

export const getDocsMarkdownResponse = async (pathname: string) => {
	let page: ReturnType<typeof source.getPage>;
	try {
		const route = getMarkdownRoute(pathname);
		if (!route) {
			return null;
		}
		const target = apiGuideRedirects.get(route);
		if (target) {
			return new Response(null, {
				status: 301,
				headers: { ...cacheHeaders.stable, Location: target + markdownSuffix },
			});
		}
		page = source.getPage(route.split('/').filter(Boolean));
	} catch (error) {
		if (!(error instanceof URIError)) {
			throw error;
		}
		return new Response('Not found', { status: 404 });
	}

	if (!page) {
		return new Response('Not found', { status: 404 });
	}

	const text = await getDocsPageMarkdown(page);

	return new Response(text, {
		headers: {
			'Content-Type': 'text/markdown; charset=utf-8',
			...cacheHeaders.stable,
			Link: `<${getCanonicalUrl(page.url)}>; rel="canonical"`,
		},
	});
};
