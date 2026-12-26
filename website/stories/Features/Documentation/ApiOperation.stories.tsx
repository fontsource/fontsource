import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';

import { ApiOperation } from '@/components/docs/ApiOperation';

const meta = { component: ApiOperation } satisfies Meta<typeof ApiOperation>;
export default meta;

type Story = StoryObj<typeof meta>;

export const Family: Story = {
	args: { method: 'get', path: '/v1/fonts/{id}' },
	play: async ({ canvas, userEvent }) => {
		await userEvent.click(await canvas.findByRole('tab', { name: '404' }));
		await expect(await canvas.findByText('Font not found')).toBeVisible();
	},
};

export const RequestBody: Story = {
	args: { method: 'post', path: '/v1/font-packages' },
};

export const BinaryResponse: Story = {
	args: {
		method: 'get',
		path: '/v1/registry/families/{id}/artifacts/{kind}/{artifact}/files/{file}',
	},
};
