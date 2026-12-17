import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';

import { DisclosureSummary } from './DisclosureSummary';

const meta = {
	title: 'Disclosure/Disclosure summary',
	id: 'controls-disclosuresummary',

	tags: ['autodocs'],
	parameters: {
		docs: {
			description: {
				component:
					'Place the summary first inside native details. Name the content it reveals and keep other buttons outside the summary. Press Enter or Space to toggle it.',
			},
		},
	},
	component: DisclosureSummary,
	args: { children: 'Font details' },
} satisfies Meta<typeof DisclosureSummary>;
export default meta;
export const Details: StoryObj<typeof meta> = {
	render: (args) => (
		<details>
			<DisclosureSummary {...args} />
			<p>IBM Plex Sans</p>
		</details>
	),
	play: async ({ canvas, userEvent }) => {
		await userEvent.click(canvas.getByText('Font details'));
		await expect(canvas.getByText('IBM Plex Sans')).toBeVisible();
	},
};
