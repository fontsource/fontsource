import type { LoaderFunctionArgs, MetaFunction } from 'react-router';
import { useLoaderData } from 'react-router';

import { NewsletterIssuePage } from '@/components/NewsletterIssuePage';
import { issues } from '@/newsletter/issues';
import { ogMeta } from '@/utils/meta';

export const loader = ({ params }: LoaderFunctionArgs) => {
	const issue = issues.find(({ number }) => String(number) === params.issue);
	if (!issue) {
		throw new Response('Issue not found', { status: 404 });
	}
	return issue;
};

export const meta: MetaFunction<typeof loader> = ({ loaderData }) => [
	...ogMeta({
		title: loaderData
			? `${loaderData.title} — Fontsource newsletter #${loaderData.number}`
			: 'Issue not found — Fontsource',
		description:
			'Every two weeks, the Fontsource newsletter features an open-source font and shows you how to use it on the web.',
	}),
	{ name: 'robots', content: 'noindex' },
];

export default function NewsletterIssue() {
	return <NewsletterIssuePage issue={useLoaderData<typeof loader>()} />;
}
