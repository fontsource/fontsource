import type { Meta, StoryObj } from '@storybook/react-vite';

import { ToolHelp } from '@/features/font-tools/ToolHelp';
import { Workbench } from '../fixtures/Workbench';

const meta = {
	title: 'Pages/Font workbench',
	id: 'pages-fontworkbench',

	component: Workbench,
	decorators: [
		(Story) => (
			<main>
				<Story />
			</main>
		),
	],
} satisfies Meta<typeof Workbench>;
export default meta;
type Story = StoryObj<typeof meta>;

export const ConverterHelp: Story = {
	render: () => <ToolHelp preset="converter" />,
};
export const OptimizerHelp: Story = {
	render: () => <ToolHelp preset="optimizer" />,
};
export const ViewerHelp: Story = { render: () => <ToolHelp /> };

export const Variable: Story = {};

export const Batch: Story = { args: { source: 'batch' } };

export const Processing: Story = { args: { phase: 'processing' } };
export const Complete: Story = { args: { phase: 'complete' } };
