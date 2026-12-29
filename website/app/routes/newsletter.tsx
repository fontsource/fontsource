import type { LoaderFunctionArgs, MetaFunction } from 'react-router';
import { useLoaderData } from 'react-router';

import { NewsletterPage } from '@/components/NewsletterPage';
import { archive } from '@/newsletter/issues';
import { preloadTurnstile, subscribe } from '@/newsletter/signup';
import { signupSiteKey } from '@/newsletter/signup.server';
import { cloudflareContext } from '@/utils/cloudflare-context';
import { ogMeta } from '@/utils/meta';

export const loader = ({ context }: LoaderFunctionArgs) => ({
	issues: archive,
	sitekey: signupSiteKey(context.get(cloudflareContext).env),
});

export const meta: MetaFunction = () => [
	...ogMeta({
		title: 'Fontsource Digest',
		description:
			'A typography newsletter for designers and developers. Get a roundup of open-source fonts, tools, news, and articles every other Thursday.',
	}),
	{ name: 'robots', content: 'noindex' },
];

export default function Newsletter() {
	const { issues, sitekey } = useLoaderData<typeof loader>();
	return (
		<NewsletterPage
			issues={issues}
			onEmailInput={sitekey ? preloadTurnstile : undefined}
			onSubscribe={subscribe.bind(null, sitekey)}
		/>
	);
}
