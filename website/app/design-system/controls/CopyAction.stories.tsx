import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';

import { CopyAction, CopyButton } from './CopyAction';

const meta = {
	title: 'Actions/Copy action',
	id: 'controls-copyaction',

	tags: ['autodocs'],
	parameters: {
		docs: {
			description: {
				component:
					'Copy a ready-to-use value, such as a CSS declaration. Name the value in the button label. Use icon-only copy for a code block where the target is clear.',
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

export const IconOnly: StoryObj<typeof meta> = {
	args: { iconOnly: true, label: 'Copy code' },
};
export const Copied: StoryObj<typeof meta> = {
	render: (args) => <CopyButton {...args} feedback="Copied" onClick={fn()} />,
};
export const Failed: StoryObj<typeof meta> = {
	render: (args) => (
		<CopyButton {...args} feedback="Copy failed" onClick={fn()} />
	),
};
export const LongLabel: StoryObj<typeof meta> = {
	args: { label: 'Copy variable font CSS for IBM Plex Sans' },
};
