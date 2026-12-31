import type { Meta, StoryObj } from '@storybook/react-vite';
import { useArgs } from 'storybook/preview-api';

import { catalogFontSize, previewFontSize } from '@/utils/preview-defaults';
import { RangeField } from './RangeField';

const meta = {
	title: 'Inputs/Range field',
	id: 'controls-rangefield',

	parameters: {
		docs: {
			description: {
				component:
					'Use editor for family typography, compact for specimen and export controls, and inline for the browse toolbar. The feature supplies units, limits and valid steps. Use fixed for a single valid value and disabled for a temporarily unavailable control. [Compare sliders](?path=/story/comparisons-sliders--all-sliders).',
			},
		},
	},
	component: RangeField,
	tags: ['autodocs'],
	decorators: [
		(Story) => (
			<div style={{ maxWidth: 380 }}>
				<Story />
			</div>
		),
	],
	args: {
		...previewFontSize,
		step: 1,
		value: 72,
		variant: 'editor',
		disabled: false,
		fixed: false,
		onChange: () => {},
	},
	argTypes: {
		variant: { control: 'radio', options: ['editor', 'inline', 'compact'] },
	},
	render: function Field(args) {
		const [, update] = useArgs();
		return (
			<RangeField
				{...args}
				onChange={(value) => {
					update({ value });
				}}
			/>
		);
	},
} satisfies Meta<typeof RangeField>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Editor: Story = {};
export const Compact: Story = { args: { variant: 'compact' } };
export const Inline: Story = {
	args: {
		variant: 'inline',
		value: 32,
		...catalogFontSize,
	},
};
export const Fractional: Story = {
	args: {
		label: 'Letter spacing',
		value: 1.5,
		min: -10,
		max: 40,
		step: 0.5,
		description: 'Changes the space between characters.',
	},
};
export const Discrete: Story = {
	args: {
		label: 'Weight',
		tag: 'wght',
		value: 400,
		min: 300,
		max: 700,
		unit: '',
		restrictToMarks: true,
		marks: [{ value: 300 }, { value: 400 }, { value: 700 }],
	},
};
export const Disabled: Story = { args: { variant: 'compact', disabled: true } };
export const Fixed: Story = {
	args: {
		fixed: true,
		label: 'Weight',
		value: 400,
		min: 400,
		max: 400,
		unit: '',
	},
};
