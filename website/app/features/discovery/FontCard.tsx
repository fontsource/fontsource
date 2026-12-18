import type { ListRegistryLanguagesResponse } from '@fontsource-utils/api';
import { Button, Group, Text } from '@mantine/core';
import { useIntersection } from '@mantine/hooks';
import { type Ref, useState } from 'react';
import { Link, useLocation } from 'react-router';

import { Skeleton } from '@/components/Skeleton';
import { useFontPreview } from '@/hooks/useFontPreview';
import { websitePreviewHref } from '@/utils/cdn';
import {
	getDefaultRegistryPreviewSource,
	getFontFamilyStack,
	getFontPreviewFamily,
	getPreviewLanguageTag,
} from '@/utils/font-preview';
import type { FontSummary } from '@/utils/font-summary';
import {
	getRecommendedPreviewLanguage,
	getRecommendedPreviewText,
} from '@/utils/language/language';
import { rememberSearch } from '@/utils/preview-handoff';
import { resetPreviewStylesheet } from '@/utils/preview-stylesheet';
import type { RegistryFamily } from '@/utils/registry';
import classes from './FontCard.module.css';

interface FontCardProps {
	font: FontSummary;
	layout?: 'grid' | 'list';
	preview?: string;
	selectedPreviewText?: string;
	previewLanguageId?: string;
	languages?: ListRegistryLanguagesResponse;
	previewHeight?: number;
	size: number;
	eagerStylesheet?: boolean;
}

const registryOrigin = 'https://api.fontsource.org';

const loadRegistryCardFont = async (
	id: string,
	family: string,
	signal: AbortSignal,
) => {
	const response = await fetch(
		`${registryOrigin}/v1/registry/families/${encodeURIComponent(id)}`,
		{ signal },
	);
	if (!response.ok) {
		throw new Error('Registry font preview unavailable');
	}
	const registry = (await response.json()) as RegistryFamily;
	const source = getDefaultRegistryPreviewSource(registry);
	if (!source) {
		throw new Error('Registry font preview source missing');
	}
	const urls = [source.previewUrl, source.downloadUrl]
		.filter(Boolean)
		.map(
			(url) =>
				`url(${JSON.stringify(new URL(url ?? '', registryOrigin).href)})`,
		);
	return new FontFace(family, urls.join(', ')).load();
};

const FontCard = ({
	font,
	layout = 'grid',
	preview,
	selectedPreviewText,
	previewLanguageId,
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
	const previewText =
		preview ?? getRecommendedPreviewText(font, 'short', languages);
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

	const sampleLanguage = selectedPreviewText
		? languages?.find((language) => language.id === previewLanguageId)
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
				layout,
				previewHeight,
				size,
				// Let the family choose a supported sample for its current source.
				selectedPreviewText:
					selectedPreviewText === sampleLanguage?.sampleText?.short
						? undefined
						: selectedPreviewText,
				previewLanguageId,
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
	layout = 'grid',
	size,
	previewHeight,
	selectedPreviewText,
	previewLanguageId,
	previewText,
	previewStatus,
	fontFamily,
	sampleLanguage,
	ref,
	stylesheetHref,
}: Pick<
	FontCardProps,
	| 'size'
	| 'layout'
	| 'previewHeight'
	| 'selectedPreviewText'
	| 'previewLanguageId'
> & {
	font: Pick<FontSummary, 'family' | 'id' | 'variable'>;
	previewText: string;
	previewStatus: ReturnType<typeof useFontPreview>;
	onRetry?: () => void;
	fontFamily: string;
	sampleLanguage?: ListRegistryLanguagesResponse[number];
	ref?: Ref<HTMLDivElement>;
	stylesheetHref?: string;
}) {
	const location = useLocation();
	const previewFailed = previewStatus === 'unavailable';
	return (
		<div className={classes.wrapper} data-layout={layout} ref={ref}>
			{stylesheetHref && (
				<link rel="preload" as="style" href={stylesheetHref} />
			)}
			<Link
				className={classes.link}
				prefetch="intent"
				to={`/fonts/${font.id}`}
				state={{
					fontResults: `${location.pathname}${location.search}`,
					searchKey: location.key,
					previewLanguageId,
				}}
				onClick={() =>
					rememberSearch(location.key, font.id, selectedPreviewText)
				}
			>
				<div className={classes.preview}>
					{previewFailed ? (
						<Text c="dimmed" mih={layout === 'grid' ? previewHeight : 72}>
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
						{font.family}
					</Text>
					{font.variable && (
						<Text fz={15} fw={700} component="span">
							Variable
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
					aria-label={`Retry preview for ${font.family}`}
					onClick={onRetry}
				>
					Retry preview
				</Button>
			)}
		</div>
	);
}

export { FontCard };
