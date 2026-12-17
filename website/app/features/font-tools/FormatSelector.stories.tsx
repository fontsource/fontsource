import type { Meta, StoryObj } from '@storybook/react-vite';
import { useArgs } from 'storybook/preview-api';

import { ToolPanel } from '../../../stories/fixtures/tools';
import { FormatSelector } from './FormatSelector';
import { defaultOutput } from './model';

const formats = defaultOutput('converter').formats;
const meta: Meta<typeof FormatSelector> = {
	title: 'Font tools/Format selector',
	id: 'features-font-tools-formatselector',

	component: FormatSelector,
	tags: ['autodocs'],
	decorators: [
		(Story) => (
			<ToolPanel>
				<Story />
			</ToolPanel>
		),
	],
	args: { formats, disabled: false, onChange: () => {} },
	render: function Selector(args) {
		const [, update] = useArgs();
		return (
			<FormatSelector
				{...args}
				onChange={(key, checked) => {
					update({ formats: { ...args.formats, [key]: checked } });
				}}
			/>
		);
	},
};
export default meta;
type Story = StoryObj<typeof meta>;
export const Web: Story = {};
export const Multiple: Story = {
	args: { formats: { ...formats, woff: true, ttf: true } },
};
export const None: Story = { args: { formats: { ...formats, woff2: false } } };
export const Disabled: Story = { args: { disabled: true } };
