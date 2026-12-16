import type { Meta, StoryObj } from '@storybook/react-vite';

import { Workbench } from '../fixtures/Workbench';

const meta = {
	component: Workbench,
} satisfies Meta<typeof Workbench>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Variable: Story = {};

export const Batch: Story = { args: { source: 'batch' } };

export const Processing: Story = { args: { phase: 'processing' } };
export const Complete: Story = { args: { phase: 'complete' } };
