import { asMarkdown } from 'fumadocs-core/server';
import { Link } from 'react-router';

import classes from './MethodBadge.module.css';

export function MethodBadge({ method }: { method: string }) {
	return (
		<span className={classes.badge} data-method={method}>
			{method}
		</span>
	);
}

export function EndpointLink({
	method,
	href,
	title,
	path,
}: {
	method: string;
	href: string;
	title: string;
	path: string;
}) {
	if (asMarkdown()) {
		return `- [${title}](${href}) · \`${method} ${path}\`\n`;
	}

	return (
		<Link to={href} className={classes.endpoint} prefetch="intent">
			<MethodBadge method={method} />
			<span>{title}</span>
			<code>
				{Array.from(path.matchAll(/\/[^/]+/g), (segment) => (
					<span key={segment.index}>{segment[0]}</span>
				))}
			</code>
		</Link>
	);
}
