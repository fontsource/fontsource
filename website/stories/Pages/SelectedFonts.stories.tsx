import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { fn } from 'storybook/test';

import { CurrentProjectPage } from '@/features/projects/CurrentProjectPage';
import classes from '@/features/projects/CurrentProjectPage.module.css';
import { FontSetRow } from '@/features/projects/FontSetFamilyRow';
import {
	FontSetOutput,
	type ZipDownloadState,
} from '@/features/projects/FontSetOutput';
import { item } from '../fixtures/project';
import { Stores } from '../fixtures/Stores';

function Selected({ state = 'idle' }: { state?: ZipDownloadState }) {
	const [removed, setRemoved] = useState(false);
	if (removed) {
		return (
			<Stores>
				<CurrentProjectPage />
			</Stores>
		);
	}
	return (
		<div className={classes.page}>
			<FontSetOutput
				items={[item]}
				outputsReady
				downloadZip={fn()}
				zipDownloadState={state}
				zipProgress={1}
				zipError="The archive could not be created."
			/>
			<FontSetRow
				item={item}
				busy={state === 'preparing'}
				onRemove={() => setRemoved(true)}
			/>
		</div>
	);
}
const meta = {
	title: 'Pages/Selected fonts',
	id: 'pages-selectedfonts',
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const Empty: Story = {
	render: () => (
		<Stores>
			<CurrentProjectPage />
		</Stores>
	),
};
export const Download: Story = { render: () => <Selected /> };
export const Setup: Story = {
	parameters: { route: '/selected-fonts?view=website' },
	render: () => <Selected />,
};
export const Preparing: Story = {
	render: () => <Selected state="preparing" />,
};
export const Failed: Story = { render: () => <Selected state="error" /> };
