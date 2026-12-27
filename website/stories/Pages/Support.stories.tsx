import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';

import { SupportPage } from '@/components/SupportPage';

const meta = {
	component: SupportPage,
	parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof SupportPage>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const CharacterSelected: Story = {
	play: async ({ canvas, userEvent }) => {
		await userEvent.click(canvas.getByText('&'));
		await expect(canvas.getByRole('status')).toHaveTextContent('& · U+0026');
	},
};
