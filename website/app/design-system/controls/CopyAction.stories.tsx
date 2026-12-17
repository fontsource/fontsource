import type { Meta, StoryObj } from '@storybook/react-vite';

import { CopyAction } from './CopyAction';

const meta = {
	title: 'Actions/Copy action',
	id: 'controls-copyaction',

	tags: ['autodocs'],
	parameters: {
		docs: {
			description: {
				component:
					'Copy a ready-to-use value, such as a CSS declaration. Name the value in the button label. Use an icon action for commands that do not write to the clipboard.',
			},
		},
	},
	component: CopyAction,
	args: { value: 'font-weight: 450;', label: 'Copy CSS' },
} satisfies Meta<typeof CopyAction>;
export default meta;
export const Default: StoryObj<typeof meta> = {};
export const Inline: StoryObj<typeof meta> = {
	args: { inline: true, label: 'Copy style CSS' },
};
