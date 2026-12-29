import { IconArrowLeft, IconArrowRight } from '@tabler/icons-react';
import Markdown from 'markdown-to-jsx';
import type { ComponentProps } from 'react';
import { Link } from 'react-router';

import type { NewsletterIssue } from '@/newsletter/issues';
import classes from './NewsletterPage.module.css';

function IssueLink({ href, ...props }: ComponentProps<'a'>) {
	const url = href && URL.parse(href, 'https://fontsource.org');
	if (
		url &&
		(url.protocol === 'https:' || url.protocol === 'http:') &&
		url.hostname !== 'fontsource.org' &&
		!url.hostname.endsWith('.fontsource.org') &&
		![...url.searchParams.keys()].some((key) => /^utm_/i.test(key))
	) {
		// Preserve the original query encoding and any trailing fragment.
		url.search += `${url.search ? '&' : ''}utm_source=fontsource-digest&utm_medium=referral`;
		return <a {...props} href={url.href} />;
	}
	return <a {...props} href={href} />;
}

// Markdown omits the alt attribute for decorative thumbnails.
function IssueImage({ alt = '', ...props }: ComponentProps<'img'>) {
	return <img alt={alt} {...props} />;
}

export function NewsletterIssuePage({ issue }: { issue: NewsletterIssue }) {
	return (
		<div className={classes.page}>
			<article className={classes.issue}>
				<nav aria-label="Newsletter">
					<Link to="/newsletter#archive">
						<IconArrowLeft aria-hidden size={18} />
						All issues
					</Link>
					<Link to="/newsletter">
						Subscribe
						<IconArrowRight aria-hidden size={18} />
					</Link>
				</nav>
				<header>
					<h1>{issue.title}</h1>
					<p>
						Issue #{issue.number} ·{' '}
						<time dateTime={issue.date}>{issue.dateLabel}</time>
					</p>
				</header>
				<Markdown
					options={{
						disableParsingRawHTML: true,
						overrides: { a: IssueLink, img: IssueImage },
					}}
				>
					{issue.body}
				</Markdown>
			</article>
		</div>
	);
}
