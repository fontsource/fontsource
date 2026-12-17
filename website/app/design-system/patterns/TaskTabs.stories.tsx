import { Tabs } from '@mantine/core';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';

import { TaskTabs } from './TaskTabs';

const meta = {
	title: 'Task tabs',
	id: 'patterns-tasktabs',

	tags: ['autodocs'],
	parameters: {
		controls: { include: ['label', 'descriptions'] },
		docs: {
			description: {
				component:
					'Switch between downloading files and setting up a project. Match each tab value to a panel in the same Tabs container and label the tab list. Use a segmented field for a setting within one panel.',
			},
		},
	},
	component: TaskTabs,
	args: { files: 'files', setup: 'setup', label: 'Font output' },
	decorators: [
		(Story) => (
			<Tabs defaultValue="files">
				<Story />
				<Tabs.Panel value="files">Download ZIP</Tabs.Panel>
				<Tabs.Panel value="setup">Install via npm</Tabs.Panel>
			</Tabs>
		),
	],
} satisfies Meta<typeof TaskTabs>;
export default meta;
export const Family: StoryObj<typeof meta> = { args: { descriptions: true } };
export const FontSet: StoryObj<typeof meta> = {
	play: async ({ canvas, userEvent }) => {
		await userEvent.click(canvas.getByRole('tab', { name: 'Developer setup' }));
		await expect(canvas.getByText('Install via npm')).toBeVisible();
	},
};
