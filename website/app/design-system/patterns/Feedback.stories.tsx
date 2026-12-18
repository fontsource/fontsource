import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn } from 'storybook/test';

import { Feedback } from './Feedback';

const meta = {
	title: 'Feedback',

	tags: ['autodocs'],
	parameters: {
		docs: {
			description: {
				component:
					'Use a status for empty results and an alert for a blocking failure. Offer a retry only when the same operation can be repeated without changing the input.',
			},
		},
	},
	component: Feedback,
	args: { children: 'No matching fonts.' },
} satisfies Meta<typeof Feedback>;
export default meta;
export const Empty: StoryObj<typeof meta> = {};
export const Recoverable: StoryObj<typeof meta> = {
	args: {
		role: 'alert',
		children: 'OpenType features couldn’t load.',
		retry: fn(),
	},
	play: async ({ canvas, userEvent, args }) => {
		await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));
		await expect(args.retry).toHaveBeenCalledOnce();
	},
};
export const Loading: StoryObj<typeof meta> = {
	args: { children: 'Loading font details…' },
};
