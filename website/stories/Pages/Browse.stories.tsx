import type { Meta, StoryObj } from '@storybook/react-vite';

import { Discovery } from '../fixtures/Discovery';

const meta = {
	component: Discovery,
	render: (args) => (
		<Discovery key={`${args.status}:${args.layout}`} {...args} />
	),
} satisfies Meta<typeof Discovery>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Grid: Story = {};
export const List: Story = { args: { layout: 'list' } };

export const Loading: Story = { args: { status: 'loading' } };
export const NoResults: Story = { args: { status: 'empty' } };
export const Unavailable: Story = { args: { status: 'failed' } };
