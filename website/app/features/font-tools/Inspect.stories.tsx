import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';

import { Workbench } from '../../../stories/fixtures/Workbench';

const meta = {
	title: 'Font tools/Inspect',

	component: Workbench,
	args: { panel: 'inspect' },
} satisfies Meta<typeof Workbench>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Variable: Story = {};
export const Static: Story = { args: { source: 'static' } };
export const MissingCharacters: Story = { args: { text: 'Hello 世界' } };
export const PreviewUnavailable: Story = { args: { source: 'unsupported' } };
export const Metadata: Story = {
	play: async ({ canvas, userEvent }) => {
		await userEvent.click(canvas.getByText('Font details'));
		await expect(
			await canvas.findByText('Preview OpenType features'),
		).toBeVisible();
	},
};
