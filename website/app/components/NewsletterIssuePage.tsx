import { IconArrowLeft, IconArrowRight } from '@tabler/icons-react';
import Markdown from 'markdown-to-jsx';
import { Link } from 'react-router';

import type { NewsletterIssue } from '@/newsletter/issues';
import classes from './NewsletterPage.module.css';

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
				<Markdown options={{ disableParsingRawHTML: true }}>
					{issue.body}
				</Markdown>
			</article>
		</div>
	);
}
