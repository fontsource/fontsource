import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';

import { SegmentedField } from './SegmentedField';

const meta = {
	title: 'Selection/Segmented field',
	id: 'controls-segmentedfield',

	tags: ['autodocs'],
	parameters: {
		docs: {
			description: {
				component:
					'Choose one setting from a short list. Give the group an accessible name and use arrow keys to change the selection. Use task tabs instead when switching panels.',
			},
		},
	},
	component: SegmentedField,
	args: { 'aria-label': 'Delivery', data: ['Package', 'CDN'] },
} satisfies Meta<typeof SegmentedField>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Standard: Story = {
	play: async ({ canvas, userEvent }) => {
		const cdn = canvas.getByRole('radio', { name: 'CDN' });
		await userEvent.click(cdn);
		await expect(cdn).toBeChecked();
	},
};
export const Compact: Story = {
	args: {
		density: 'compact',
		data: ['Typography', 'Variable', 'Features'],
		'aria-label': 'Preview settings',
	},
};
export const Disabled: Story = { args: { disabled: true } };
