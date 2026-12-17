import type { Meta, StoryObj } from '@storybook/react-vite';
import { IconX } from '@tabler/icons-react';
import { expect, fn } from 'storybook/test';

import { IconAction } from './IconAction';

const meta = {
	title: 'Actions/Icon action',
	id: 'controls-iconaction',

	tags: ['autodocs'],
	parameters: {
		docs: {
			description: {
				component:
					'Use an icon for a familiar, repeated action. Include the target in its accessible label, such as “Remove Abel”. Use a text button if the action is hard to recognize.',
			},
		},
	},
	component: IconAction,
	args: { label: 'Remove Abel', icon: <IconX size={18} />, onClick: fn() },
} satisfies Meta<typeof IconAction>;
export default meta;
export const Remove: StoryObj<typeof meta> = {
	play: async ({ canvas, args, userEvent }) => {
		await userEvent.click(canvas.getByRole('button', { name: 'Remove Abel' }));
		await expect(args.onClick).toHaveBeenCalledOnce();
	},
};
export const Disabled: StoryObj<typeof meta> = { args: { disabled: true } };
