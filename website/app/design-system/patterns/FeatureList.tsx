import { Switch } from '@mantine/core';

import {
	getOpenTypeFeatureDescription,
	getOpenTypeFeatureName,
} from '@/utils/registry';
import classes from './FeatureList.module.css';

export function FeatureList({
	tags,
	isEnabled,
	onChange,
}: {
	tags: readonly string[];
	isEnabled: (tag: string) => boolean;
	onChange: (tag: string, checked: boolean) => void;
}) {
	return (
		<ul className={classes.featureList}>
			{tags.map((tag) => (
				<li key={tag}>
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
				</li>
			))}
		</ul>
	);
}
