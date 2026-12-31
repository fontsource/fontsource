import { IconArrowRight } from '@tabler/icons-react';
import { lazy, Suspense } from 'react';
import { Link, useLocation } from 'react-router';

import {
	FamilyActions,
	FamilyDeprecationNotice,
	FamilyIdentity,
	FamilyTabs,
	familyNavigation,
} from '@/components/font-page/FamilyPageShell';
import { type FontCardSummary, getFontDisplayName } from '@/utils/font-summary';
import classes from './FamilyPreview.module.css';
import {
	PreviewCapabilitiesLoader,
	PreviewProvider,
} from './FamilyPreviewContext';
import { PreviewDrawer, PreviewInspector } from './FamilyPreviewInspector';
import { PreviewCanvas, PreviewToolbar } from './FamilyPreviewSpecimen';
import type { PreviewEditorProps } from './FamilyPreviewState';
import familyStyles from './FamilyStyles.module.css';

const ReplacementPreviews = lazy(() => import('./ReplacementPreviews'));

interface FamilyInfo {
	summary: string;
	styles: { path: string; label: string }[];
	replacementPreviews?: FontCardSummary[];
}

export const FamilyPreview = ({
	summary,
	styles,
	replacementPreviews,
	...props
}: PreviewEditorProps & FamilyInfo) => (
	<PreviewProvider {...props}>
		<PreviewCapabilitiesLoader />
		<PreviewLayout
			metadata={props.metadata}
			registry={props.registry}
			summary={summary}
			styles={styles}
			replacementPreviews={replacementPreviews}
		/>
	</PreviewProvider>
);

export const PreviewLayout = (
	props: Pick<PreviewEditorProps, 'metadata' | 'registry'> &
		Partial<FamilyInfo>,
) => {
	const { metadata, registry, summary, styles, replacementPreviews } = props;
	const navigation = familyNavigation(useLocation(), true);
	return (
		<section className={classes.page}>
			<div className={classes.workbench}>
				<div className={classes.identityPanel}>
					<div>
						<FamilyIdentity metadata={metadata} registry={registry} />
						<Link
							className={classes.licenseSignal}
							to={`/fonts/${metadata.id}/about#license`}
							state={navigation}
						>
							{registry.license.id === 'OFL-1.1'
								? 'Free for commercial use · OFL-1.1'
								: `${registry.license.id} license`}
						</Link>
					</div>
					<FamilyActions metadata={metadata} registry={registry} />
				</div>

				<FamilyDeprecationNotice
					registry={registry}
					previewCount={replacementPreviews?.length}
				/>
				<FamilyTabs metadata={metadata} registry={registry} contained />

				<div className={classes.studio}>
					<div className={classes.specimenColumn}>
						<PreviewToolbar />
						<PreviewCanvas />
					</div>

					<aside className={classes.inspector} aria-label="Preview settings">
						<PreviewInspector idPrefix="desktop-preview" embedded />
					</aside>
				</div>

				{summary && !registry.deprecation?.retired && (
					<div className={classes.familyInfo}>
						<div>
							<h2>
								<Link to={`/fonts/${metadata.id}/about`} state={navigation}>
									About {getFontDisplayName(metadata, registry)}
									<IconArrowRight aria-hidden size={16} />
								</Link>
							</h2>
							<p>{summary}</p>
						</div>
						<nav aria-labelledby="related-styles-heading">
							<h2 id="related-styles-heading">
								<Link to="/browse">
									Browse by style <IconArrowRight aria-hidden size={16} />
								</Link>
							</h2>
							{styles?.length ? (
								<ul className={familyStyles.list}>
									{styles.map(({ path, label }) => (
										<li key={path}>
											<Link to={path}>{label}</Link>
										</li>
									))}
								</ul>
							) : null}
						</nav>
					</div>
				)}
			</div>

			{replacementPreviews?.length ? (
				<Suspense fallback={null}>
					<ReplacementPreviews fonts={replacementPreviews} />
				</Suspense>
			) : null}
			<PreviewDrawer />
		</section>
	);
};
