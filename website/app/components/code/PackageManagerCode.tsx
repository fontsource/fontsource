import { Tabs, type TabsPanelProps } from '@mantine/core';
import type { ReactNode } from 'react';

import { usePackageManager } from '@/hooks/usePackageManager';
import {
	getPackageManagerCommands,
	packageManagerValues,
} from '@/utils/docs/packageManagers';
import { CodeHighlight, CodeWrapper } from './Code';
import classes from './PackageManagerCode.module.css';

export const PackageManagerPanel = (props: TabsPanelProps) => (
	<Tabs.Panel pt="xs" {...props} />
);

export interface PackageManagerProps {
	cmd: string;
	exact?: boolean;
	children?: ReactNode;
}

export const PackageManagerCode = ({
	cmd,
	exact,
	children,
}: PackageManagerProps) => {
	const [packageManager, setPackageManager] = usePackageManager('npm');

	return (
		<Tabs
			keepMounted={false}
			value={packageManager}
			onChange={(value) => {
				if (value) {
					setPackageManager(value);
				}
			}}
			className={classes.wrapper}
			classNames={{ tab: classes.tab }}
		>
			<Tabs.List>
				{packageManagerValues.map((value) => (
					<Tabs.Tab value={value} key={value}>
						{value}
					</Tabs.Tab>
				))}
			</Tabs.List>

			<div className={classes.panels}>
				{children ??
					getPackageManagerCommands(cmd, exact).map(({ value, command }) => (
						<PackageManagerPanel value={value} key={value}>
							<CodeWrapper language="sh" code={command}>
								<CodeHighlight code={command} language="sh" />
							</CodeWrapper>
						</PackageManagerPanel>
					))}
			</div>
		</Tabs>
	);
};
