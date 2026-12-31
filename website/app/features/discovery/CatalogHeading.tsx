import { Link } from 'react-router';

import { ContentHeader } from '@/components/layout/ContentHeader';
import classes from '@/styles/browse.module.css';
import type { DiscoveryPage } from '@/utils/discovery';

export function CatalogHeading({
	page,
	sponsor,
}: {
	sponsor?: React.ReactNode;
	page: Pick<DiscoveryPage, 'heading' | 'intro' | 'alternative' | 'related'>;
}) {
	return (
		<ContentHeader
			title={page.heading}
			description={
				<>
					{page.intro}
					{page.alternative && (
						<>
							{' '}
							See <a href={page.alternative.path}>{page.alternative.label}</a>.
						</>
					)}
				</>
			}
		>
			{page.related?.length ? (
				<nav
					className={`${classes.navigation} ${classes.relatedStyles}`}
					aria-label="Related styles"
				>
					{page.related.map(({ path, label }) => (
						<Link key={path} to={path}>
							{label}
						</Link>
					))}
				</nav>
			) : (
				sponsor
			)}
		</ContentHeader>
	);
}
