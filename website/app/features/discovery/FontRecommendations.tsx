import type { ListLanguagesResponse } from '@fontsource-utils/api';
import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router';

import { previewLink } from '@/utils/preview-handoff';
import type { FontRecommendation } from '@/utils/search';
import classes from './FontRecommendations.module.css';

export function FontRecommendations({
	recommendation,
	layout,
	count,
	onFamilyPage,
	previewText,
	previewLanguage,
	children,
}: {
	recommendation: FontRecommendation;
	layout: 'grid' | 'list';
	count: number;
	onFamilyPage?: boolean;
	previewText?: string;
	previewLanguage?: ListLanguagesResponse[number];
	children: ReactNode;
}) {
	const location = useLocation();
	const { original } = recommendation;
	const retired = recommendation.kind === 'replacement';
	const heading = retired
		? count === 1
			? 'Recommended replacement for'
			: 'Recommended replacements for'
		: count === 1
			? 'Open-source alternative to'
			: 'Open-source alternatives to';
	return (
		<section
			className={classes.recommendations}
			id={onFamilyPage ? 'replacements' : undefined}
		>
			<h2>{`${heading} ${original}`}</h2>
			<p>
				{onFamilyPage ? (
					'Edit the preview above to compare the same text here.'
				) : retired ? (
					<>
						The original family is retired and won’t receive updates.{' '}
						<Link
							{...previewLink(location, {
								familyId: recommendation.originalId,
								text: previewLanguage ? undefined : previewText,
								language: previewLanguage,
							})}
						>
							View the original {original}
						</Link>
					</>
				) : (
					'This font isn’t available on Fontsource. Try your own text in the preview field.'
				)}
			</p>
			<div className={classes.cards} data-layout={layout}>
				{children}
			</div>
		</section>
	);
}
