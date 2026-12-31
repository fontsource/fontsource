import { getFamily, type ListLanguagesResponse } from '@fontsource-utils/api';
import { Button, Group, Text } from '@mantine/core';
import { useIntersection } from '@mantine/hooks';
import { type Ref, useState } from 'react';
import { Link, useLocation } from 'react-router';

import { Skeleton } from '@/components/Skeleton';
import { useFontPreview } from '@/hooks/useFontPreview';
import { sourceUrl, websitePreviewHref } from '@/utils/cdn';
import { recommendationLabel, recommendationReason } from '@/utils/font-labels';
import {
	getDefaultRegistryPreviewSource,
	getFontFamilyStack,
	getFontPreviewFamily,
	getPreviewLanguageTag,
} from '@/utils/font-preview';
import {
	type FontCardSummary,
	type FontSummary,
	getFontDisplayName,
} from '@/utils/font-summary';
import { getRecommendedPreviewLanguage } from '@/utils/language/language';
import { previewLink } from '@/utils/preview-handoff';
import { resetPreviewStylesheet } from '@/utils/preview-stylesheet';
import type { FontRecommendation } from '@/utils/search';
import classes from './FontCard.module.css';

interface FontCardProps {
	font: FontCardSummary;
	recommendation?: FontRecommendation;
	fromFamilyId?: string;
	previewText: string;
	layout?: 'grid' | 'list';
	hasSelectedText?: boolean;
	previewLanguage?: ListLanguagesResponse[number];
	languages?: ListLanguagesResponse;
	previewHeight?: number;
	size: number;
	eagerStylesheet?: boolean;
}

const loadRegistryCardFont = async (
	id: string,
	family: string,
	signal: AbortSignal,
) => {
	const registry = await getFamily({ id }, { signal });
	const source = getDefaultRegistryPreviewSource(registry);
	if (!source) {
		throw new Error('Registry font preview source missing');
	}
	const original = sourceUrl(source.sha256);
	const urls = source.previewUrl
		? [new URL(source.previewUrl, original).href, original]
		: [original];
	return new FontFace(
		family,
		urls.map((url) => `url(${JSON.stringify(url)})`).join(', '),
	).load();
};

const FontCard = ({
	font,
	recommendation,
	fromFamilyId,
	previewText,
	layout = 'grid',
	hasSelectedText,
	previewLanguage,
	languages,
	previewHeight,
	size,
	eagerStylesheet = false,
}: FontCardProps) => {
	// Some families publish only a variable package; use its matching CSS and family.
	const stylesheetHref = websitePreviewHref(font.id, font.variable);
	const { ref, entry } = useIntersection<HTMLDivElement>({
		rootMargin: '150% 0px',
	});
	const fallbackFamily = `Fontsource Card Preview ${font.id}`;
	const [attempt, setAttempt] = useState(0);
	const previewStatus = useFontPreview({
		attempt,
		family: getFontPreviewFamily(font),
		text: previewText,
		stylesheetHref,
		enabled: eagerStylesheet || Boolean(entry?.isIntersecting),
		checkCoverage: !font.previewContext,
		loadFallback: (signal) =>
			loadRegistryCardFont(font.id, fallbackFamily, signal),
	});

	const sampleLanguage = hasSelectedText
		? previewLanguage
		: getRecommendedPreviewLanguage(font, languages ?? []);
	const fontFamily =
		previewStatus === 'fallback-ready'
			? getFontFamilyStack({ ...font, family: fallbackFamily }, false, font)
			: getFontFamilyStack(font, font.variable, font);

	return (
		<FontCardView
			onRetry={() => {
				resetPreviewStylesheet(stylesheetHref);
				setAttempt((current) => current + 1);
			}}
			{...{
				font,
				recommendation,
				fromFamilyId,
				layout,
				previewHeight,
				size,
				hasSelectedText,
				previewLanguage,
				previewText,
				previewStatus,
				fontFamily,
				sampleLanguage,
				ref,
			}}
			stylesheetHref={eagerStylesheet ? stylesheetHref : undefined}
		/>
	);
};

export function FontCardView({
	onRetry,
	font,
	recommendation,
	fromFamilyId,
	layout = 'grid',
	size,
	previewHeight,
	hasSelectedText,
	previewLanguage,
	previewText,
	previewStatus,
	fontFamily,
	sampleLanguage,
	ref,
	stylesheetHref,
}: Pick<
	FontCardProps,
	| 'size'
	| 'recommendation'
	| 'fromFamilyId'
	| 'layout'
	| 'previewHeight'
	| 'previewText'
	| 'hasSelectedText'
	| 'previewLanguage'
> & {
	font: Pick<FontSummary, 'displayName' | 'family' | 'id' | 'variable'>;
	previewStatus: ReturnType<typeof useFontPreview>;
	onRetry?: () => void;
	fontFamily: string;
	sampleLanguage?: ListLanguagesResponse[number];
	ref?: Ref<HTMLDivElement>;
	stylesheetHref?: string;
}) {
	const location = useLocation();
	const displayName = getFontDisplayName(font);
	const reason =
		recommendation && recommendationReason(recommendation, font.id);
	const previewFailed = previewStatus === 'unavailable';
	return (
		<div
			className={classes.wrapper}
			data-layout={layout}
			data-recommended={Boolean(recommendation) || undefined}
			ref={ref}
		>
			{stylesheetHref && (
				<link rel="preload" as="style" href={stylesheetHref} />
			)}
			<Link
				className={classes.link}
				prefetch="intent"
				{...previewLink(location, {
					familyId: font.id,
					fromFamilyId,
					text: hasSelectedText && !previewLanguage ? previewText : undefined,
					language: previewLanguage,
				})}
			>
				<div className={classes.preview}>
					{previewFailed ? (
						<Text
							c="dimmed"
							mih={layout === 'grid' ? (previewHeight ?? 72) : 72}
						>
							Preview unavailable
						</Text>
					) : (
						<Skeleton
							name="search-hit-preview"
							loading={previewStatus === 'loading'}
						>
							<Text
								dir={sampleLanguage?.direction ?? 'auto'}
								lang={getPreviewLanguageTag(sampleLanguage)}
								fz={size}
								mih={layout === 'grid' ? previewHeight : undefined}
								style={{ fontFamily }}
							>
								{previewText}
							</Text>
						</Skeleton>
					)}
				</div>
				<Group className={classes['text-group']}>
					<Text fz={18} fw={700} component="span">
						{displayName}
					</Text>
					{font.variable && (
						<Text fz={15} fw={700} component="span">
							Variable
						</Text>
					)}
					{recommendation &&
						(recommendation.kind !== 'replacement' || reason) && (
							<Text fz={14} fw={500} w="100%" component="span">
								{recommendation.kind !== 'replacement' &&
									recommendationLabel(recommendation)}
								{reason && <span className={classes.reason}>{reason}</span>}
							</Text>
						)}
				</Group>
			</Link>
			{previewFailed && onRetry && (
				<Button
					pos="absolute"
					top={56}
					left={24}
					size="xs"
					variant="default"
					aria-label={`Retry preview for ${displayName}`}
					onClick={onRetry}
				>
					Retry preview
				</Button>
			)}
		</div>
	);
}

export { FontCard };
