import { Link } from 'react-router';

import {
	FamilyActions,
	FamilyDeprecationNotice,
	FamilyIdentity,
	FamilyTabs,
} from '@/components/font-page/FamilyPageShell';
import classes from './FamilyPreview.module.css';
import {
	PreviewCapabilitiesLoader,
	PreviewFontStyle,
	PreviewProvider,
} from './FamilyPreviewContext';
import { PreviewDrawer, PreviewInspector } from './FamilyPreviewInspector';
import { PreviewCanvas, PreviewToolbar } from './FamilyPreviewSpecimen';
import type { PreviewEditorProps } from './FamilyPreviewState';

export const FamilyPreview = (props: PreviewEditorProps) => (
	<PreviewProvider {...props}>
		<PreviewCapabilitiesLoader />
		<PreviewLayout metadata={props.metadata} registry={props.registry} />
	</PreviewProvider>
);

export const PreviewLayout = (
	props: Pick<PreviewEditorProps, 'metadata' | 'registry'>,
) => {
	const { metadata, registry } = props;
	return (
		<section className={classes.page}>
			<PreviewFontStyle />
			<div className={classes.workbench}>
				<div className={classes.identityPanel}>
					<div>
						<FamilyIdentity metadata={metadata} registry={registry} />
						<Link
							className={classes.licenseSignal}
							to={`/fonts/${metadata.id}/about#license`}
						>
							{`${registry.license.id} license`}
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
			</div>

			<PreviewDrawer />
		</section>
	);
};
