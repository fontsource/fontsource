import { Tabs } from '@mantine/core';

import classes from './TaskTabs.module.css';
export function TaskTabs({
	files,
	setup,
	label,
	descriptions = false,
}: {
	files: string;
	setup: string;
	label: string;
	descriptions?: boolean;
}) {
	return (
		<Tabs.List className={classes.taskTabs} grow aria-label={label}>
			<Tabs.Tab value={files}>
				<span className={classes.taskTabLabel}>
					<strong>Download files</strong>
					{descriptions && (
						<>
							<small className={classes.taskTabDesktop}>
								For design apps, desktop, and self-hosting
							</small>
							<small className={classes.taskTabCompact}>
								Design and desktop
							</small>
						</>
					)}
				</span>
			</Tabs.Tab>
			<Tabs.Tab value={setup}>
				<span className={classes.taskTabLabel}>
					<strong>Developer setup</strong>
					{descriptions && (
						<>
							<small className={classes.taskTabDesktop}>
								For packages, frameworks, and websites
							</small>
							<small className={classes.taskTabCompact}>
								Packages and websites
							</small>
						</>
					)}
				</span>
			</Tabs.Tab>
		</Tabs.List>
	);
}
