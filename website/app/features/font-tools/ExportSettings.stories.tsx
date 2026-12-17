import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';

import { Workbench } from '../../../stories/fixtures/Workbench';

const meta = {
	title: 'Font tools/Export settings',
	id: 'features-font-tools-exportsettings',

	component: Workbench,
	args: { panel: 'export' },
} satisfies Meta<typeof Workbench>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Webfont: Story = {};
export const Convert: Story = { args: { preset: 'converter' } };

export const Advanced: Story = {
	args: { fixedWeight: 450 },
	play: async ({ canvas, userEvent }) => {
		await userEvent.click(canvas.getByText('Advanced settings'));
		await expect(
			await canvas.findByRole('slider', { name: 'Export weight' }),
		).toBeVisible();
	},
};
export const InvalidPath: Story = { args: { path: './my fonts' } };

export const Cancelling: Story = { args: { phase: 'stopping' } };
export const Failed: Story = { args: { phase: 'failed' } };
