import { Switch } from '@mantine/core';
import type { ReactNode } from 'react';

import {
	getOpenTypeFeatureDescription,
	getOpenTypeFeatureName,
} from '@/utils/registry';
import classes from './FeatureList.module.css';

export function FeatureList({
	action,
	tags,
	isEnabled,
	onChange,
}: {
	action?: (tag: string) => ReactNode;
	tags: readonly string[];
	isEnabled: (tag: string) => boolean;
	onChange: (tag: string, checked: boolean) => void;
}) {
	return (
		<ul className={classes.featureList}>
			{action && (
				<li className={classes.headings} aria-hidden="true">
					<span>OpenType feature</span>
					<span>Preview</span>
					<span>Keep</span>
				</li>
			)}
			{tags.map((tag) => (
				<li key={tag} className={action ? classes.withAction : undefined}>
					<Switch
						className={classes.featureControl}
						classNames={{
							body: classes.featureSwitchBody,
							track: classes.featureSwitchTrack,
							labelWrapper: classes.featureText,
							label: classes.featureLabel,
							description: classes.featureDescription,
						}}
						label={
							<>
								<strong>{getOpenTypeFeatureName(tag)}</strong>
								<code>{tag}</code>
							</>
						}
						description={getOpenTypeFeatureDescription(tag)}
						labelPosition="left"
						checked={isEnabled(tag)}
						color="purple.0"
						size="sm"
						withThumbIndicator={false}
						onChange={(event) => onChange(tag, event.currentTarget.checked)}
					/>
					{action && <div className={classes.action}>{action(tag)}</div>}
				</li>
			))}
		</ul>
	);
}
