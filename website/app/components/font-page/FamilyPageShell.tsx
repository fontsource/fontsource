import { Box, Group, Title } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import {
	IconArrowRight,
	IconArrowUpRight,
	IconHeartHandshake,
	IconInfoCircle,
} from '@tabler/icons-react';
import { Link, NavLink, useLocation } from 'react-router';

import { IconDownload } from '@/components/icons';
import { AddToCollectionMenu } from '@/features/collections/AddToCollectionMenu';
import { FavoriteButton } from '@/features/collections/FavoriteButton';
import { ProjectAddButton } from '@/features/projects/ProjectAddButton';
import { formatFontLabel } from '@/utils/font-labels';
import type { FontPageMetadata } from '@/utils/font-package';
import {
	getDefaultRegistryPreviewSource,
	getFamilyWeightLabel,
	getFontFamilyStack,
	getRegistrySourcePreviewFamily,
	specimenSubset,
} from '@/utils/font-preview';
import { getFontDisplayName } from '@/utils/font-summary';
import {
	familyReplacements,
	getRegistryFamilyKind,
	type RegistryFamily,
} from '@/utils/registry';

import '@mantine/core/styles/Notification.css';
import '@mantine/notifications/styles.css';
import notificationClasses from '@/styles/notifications.module.css';
import classes from './FamilyPageShell.module.css';
import { PreviewFont } from './PreviewFont';

type FamilyTab = 'preview' | 'glyphs' | 'about' | 'use';
interface FontPageLocationState {
	fontResults?: string;
}

export function familyNavigation(
	{ state, key }: ReturnType<typeof useLocation>,
	fromPreview: boolean,
) {
	return {
		fontResults: state?.fontResults,
		previewLanguageId: state?.previewLanguageId,
		searchKey: state?.searchKey,
		previewKey: fromPreview ? key : state?.previewKey,
	};
}

interface FamilyPageShellProps {
	metadata: FontPageMetadata;
	registry: RegistryFamily;
	tabsValue: FamilyTab;
	children: React.ReactNode;
}

const tabs: Array<{ label: string; value: FamilyTab; suffix: string }> = [
	{ label: 'Preview', value: 'preview', suffix: '' },
	{ label: 'Glyphs', value: 'glyphs', suffix: '/glyphs' },
	{ label: 'About', value: 'about', suffix: '/about' },
	{ label: 'Get font', value: 'use', suffix: '/use' },
];

const metadataSeparator = (
	<span className={classes.separator} aria-hidden>
		&middot;
	</span>
);

export const FamilyIdentity = ({
	metadata,
	registry,
}: {
	metadata: FontPageMetadata;
	registry: RegistryFamily;
}) => {
	const source = getDefaultRegistryPreviewSource(registry);
	const category = formatFontLabel(metadata.category);
	const classification = registry.classifications[0]
		? formatFontLabel(registry.classifications[0])
		: category;

	const titleText = getFontDisplayName(metadata, registry);
	const subset = specimenSubset(source, titleText);
	const previewFamily =
		source &&
		!registry.classifications.includes('symbols') &&
		getRegistryFamilyKind(registry) === 'text' &&
		registry.languages.length > 0 &&
		(!registry.primaryScript || registry.primaryScript === 'Latn')
			? `${getRegistrySourcePreviewFamily(source, subset)} Title`
			: undefined;
	const fontFamily =
		previewFamily &&
		getFontFamilyStack({ ...metadata, family: previewFamily }, false, {
			previewContext: registry.previewContext ?? {
				fallbackFamilies: ['system-ui'],
			},
		});

	const donation = registry.project?.donation;

	return (
		<div className={classes.identity}>
			<div className={classes.titleFrame}>
				{source && previewFamily && (
					<PreviewFont
						headingFamily={previewFamily}
						source={source}
						subset={subset}
					/>
				)}
				<Title
					order={1}
					className={classes.title}
					id="family-title"
					style={fontFamily ? { fontFamily } : undefined}
				>
					{titleText}
				</Title>
				{registry.status === 'deprecated' && (
					<span className={classes.deprecatedBadge}>Deprecated</span>
				)}
				{donation && (
					<a
						className={classes.donation}
						href={donation.url}
						target="_blank"
						rel="noreferrer"
					>
						<IconHeartHandshake aria-hidden size={18} />
						Donate to {donation.name}
						<IconArrowUpRight aria-hidden size={15} />
					</a>
				)}
			</div>
			<div className={classes.compactMetadata}>
				<span>
					{classification}
					{metadataSeparator}
				</span>
				<span>
					{metadata.variable ? 'Variable' : 'Static'}
					{metadataSeparator}
				</span>
				<span>{getFamilyWeightLabel(metadata, source?.weight)}</span>
			</div>
		</div>
	);
};

export const FamilyActions = ({
	metadata,
	registry,
	showGetFont = true,
}: {
	metadata: FontPageMetadata;
	registry: RegistryFamily;
	showGetFont?: boolean;
}) => {
	const location = useLocation();
	const fontSummary = {
		id: metadata.id,
		family: getFontDisplayName(metadata, registry),
		defSubset: metadata.defSubset,
		category: metadata.category,
		variable: metadata.variable,
	};

	return (
		<Group className={classes.actions} gap="sm" wrap="wrap">
			<div className={classes.utilityActions}>
				<FavoriteButton font={fontSummary} />
				<AddToCollectionMenu font={fontSummary} />
			</div>
			<ProjectAddButton
				displayName={fontSummary.family}
				familyId={metadata.id}
			/>
			{showGetFont && (
				<Link
					className={classes.getFont}
					to={`/fonts/${metadata.id}/use`}
					state={familyNavigation(
						location,
						location.pathname === `/fonts/${metadata.id}`,
					)}
				>
					<IconDownload aria-hidden height={18} stroke="currentColor" />
					Download font
				</Link>
			)}
		</Group>
	);
};

export const FamilyTabs = ({
	metadata,
	registry,
	contained = false,
}: {
	metadata: FontPageMetadata;
	registry: RegistryFamily;
	contained?: boolean;
}) => {
	const location = useLocation();
	const glyphsLabel =
		getRegistryFamilyKind(registry) === 'symbols' ? 'Symbols' : 'Glyphs';

	return (
		<nav
			className={classes.tabBar}
			aria-label={`${getFontDisplayName(metadata, registry)} pages`}
			data-contained={contained || undefined}
		>
			<div className={classes.tabList}>
				{tabs.map((tab) => (
					<NavLink
						key={tab.value}
						to={`/fonts/${metadata.id}${tab.suffix}`}
						state={familyNavigation(location, contained)}
						className={classes.tab}
						end={tab.value === 'preview'}
						prefetch="intent"
					>
						{tab.value === 'glyphs' ? glyphsLabel : tab.label}
					</NavLink>
				))}
			</div>
		</nav>
	);
};

export function FamilyDeprecationNotice({
	registry,
	previewCount,
}: {
	registry: RegistryFamily;
	previewCount?: number;
}) {
	const location = useLocation();
	if (registry.status !== 'deprecated') {
		return null;
	}
	const replacements = familyReplacements(registry);
	const retired = registry.deprecation?.retired;
	// A successful lookup may include only some of the declared successors.
	const count = previewCount ?? replacements.length;
	return (
		<aside className={classes.statusNotice} aria-label="Family deprecation">
			<IconInfoCircle size={20} aria-hidden="true" />
			<div>
				<strong>
					{retired
						? 'This family is retired and won’t receive updates.'
						: 'This family is no longer maintained.'}
				</strong>
				{retired ? (
					count > 0 && (
						<p>
							{count === 1
								? 'Please migrate to the newer font package.'
								: 'Please migrate to one of the newer font packages.'}
						</p>
					)
				) : (
					<p>You can still inspect and download the published files.</p>
				)}
			</div>
			{count > 0 && (
				<div className={classes.successors}>
					{previewCount !== undefined ? (
						<Link
							to={{ search: location.search, hash: '#replacements' }}
							state={location.state}
						>
							{previewCount === 1
								? 'Preview replacement'
								: 'Compare replacements'}
							<IconArrowRight size={16} aria-hidden="true" />
						</Link>
					) : (
						replacements.map(({ id, family }) => (
							<Link
								key={id}
								to={`/fonts/${id}`}
								aria-label={`Explore ${family}`}
							>
								{replacements.length === 1 ? `Explore ${family}` : family}
								<IconArrowRight size={16} aria-hidden="true" />
							</Link>
						))
					)}
				</div>
			)}
		</aside>
	);
}

export const FamilyPageShell = ({
	metadata,
	registry,
	tabsValue,
	children,
}: FamilyPageShellProps) => {
	const isPreview = tabsValue === 'preview';
	const location = useLocation();
	const locationState: FontPageLocationState | null = location.state;
	const resultsUrl =
		typeof locationState?.fontResults === 'string'
			? locationState.fontResults
			: '/';
	return (
		<Box
			className={classes.shell}
			data-preview={isPreview || undefined}
			data-m:load={`view-tab=${tabsValue}`}
		>
			<Notifications
				position="bottom-right"
				containerWidth={520}
				zIndex={1000}
				transitionDuration={0}
				allowDragDismiss={false}
				allowScrollDismiss={false}
				classNames={{ root: notificationClasses.container }}
			/>
			<div className={classes.backBar}>
				<Link to={resultsUrl} state={{ searchKey: location.state?.searchKey }}>
					← Back to results
				</Link>
			</div>

			{!isPreview && (
				<section
					className={classes.compactHeader}
					aria-labelledby="family-title"
				>
					<FamilyIdentity metadata={metadata} registry={registry} />
					<FamilyActions
						metadata={metadata}
						registry={registry}
						showGetFont={tabsValue !== 'use'}
					/>
				</section>
			)}

			{!isPreview && (
				<>
					<FamilyDeprecationNotice registry={registry} />
					<FamilyTabs metadata={metadata} registry={registry} />
				</>
			)}

			{children}
		</Box>
	);
};
