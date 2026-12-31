import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, screen } from 'storybook/test';

import { Workbench } from '../../../stories/fixtures/Workbench';

const meta = {
	title: 'Font tools/Inspect',

	component: Workbench,
	args: { panel: 'inspect' },
} satisfies Meta<typeof Workbench>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Variable: Story = {
	play: async ({ canvas, userEvent }) => {
		const input = canvas.getByRole('textbox', { name: 'Preview text' });
		const menu = canvas.getByRole('button', { name: 'Samples' });
		await userEvent.clear(input);
		await expect(input).toHaveValue('');
		await userEvent.click(menu);
		await userEvent.click(
			await screen.findByRole('menuitemradio', { name: 'Default' }),
		);
		await expect(input).toHaveValue('Daydream');
	},
};
export const Static: Story = { args: { source: 'static' } };
export const MissingCharacters: Story = { args: { text: 'Hello 世界' } };
export const PreviewUnavailable: Story = { args: { source: 'unsupported' } };
export const Metadata: Story = {
	play: async ({ canvas, userEvent }) => {
		await userEvent.click(canvas.getByText('Details'));
		await expect(await canvas.findByText(/Font tables/)).toBeVisible();
	},
};
export const Glyphs: Story = {
	play: async ({ canvas, userEvent }) => {
		await userEvent.click(canvas.getByRole('tab', { name: 'Glyphs' }));
		await expect(
			await canvas.findByRole('button', { name: 'Select characters' }),
		).toBeVisible();
	},
};
