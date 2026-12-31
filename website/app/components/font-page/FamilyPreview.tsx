import { Link, useLocation } from 'react-router';

import {
	FamilyActions,
	FamilyDeprecationNotice,
	FamilyIdentity,
	FamilyTabs,
	familyNavigation,
} from '@/components/font-page/FamilyPageShell';
import classes from './FamilyPreview.module.css';
import {
	PreviewCapabilitiesLoader,
	PreviewProvider,
} from './FamilyPreviewContext';
import { PreviewDrawer, PreviewInspector } from './FamilyPreviewInspector';
import { PreviewCanvas, PreviewToolbar } from './FamilyPreviewSpecimen';
import type { PreviewEditorProps } from './FamilyPreviewState';

interface FamilyInfo {
	summary: string;
	styles: { path: string; label: string }[];
}

export const FamilyPreview = ({
	summary,
	styles,
	...props
}: PreviewEditorProps & FamilyInfo) => (
	<PreviewProvider {...props}>
		<PreviewCapabilitiesLoader />
		<PreviewLayout
			metadata={props.metadata}
			registry={props.registry}
			summary={summary}
			styles={styles}
		/>
	</PreviewProvider>
);

export const PreviewLayout = (
	props: Pick<PreviewEditorProps, 'metadata' | 'registry'> &
		Partial<FamilyInfo>,
) => {
	const { metadata, registry, summary, styles } = props;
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

				<FamilyDeprecationNotice registry={registry} />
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
					<footer className={classes.familyInfo}>
						<p>{summary}</p>
						<Link to={`/fonts/${metadata.id}/about`} state={navigation}>
							About this font
						</Link>
						{styles && styles.length > 0 && (
							<nav aria-label="Related styles">
								{styles.map(({ path, label }) => (
									<Link key={path} to={path}>
										{label}
									</Link>
								))}
							</nav>
						)}
						<Link to="/browse">Browse all styles</Link>
					</footer>
				)}
			</div>
			<PreviewDrawer />
		</section>
	);
};
