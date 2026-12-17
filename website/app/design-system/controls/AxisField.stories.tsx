import type { Meta, StoryObj } from '@storybook/react-vite';
import { useArgs } from 'storybook/preview-api';
import { fn } from 'storybook/test';

import { AxisField } from './AxisField';

const meta: Meta<typeof AxisField> = {
	title: 'Inputs/Axis field',
	id: 'controls-axisfield',

	tags: ['autodocs'],
	parameters: {
		docs: {
			description: {
				component:
					'Use the font axis bounds, default and step rather than rounding fractional values. Choose the compact layout for a specimen. Use a range field for settings without axis metadata.',
			},
		},
	},
	component: AxisField,
	args: {
		value: 14,
		axis: { tag: 'opsz', min: 8, max: 144, default: 14, step: 0.5 },
		onChange: fn(),
	},
	render: function Field(args) {
		const [, update] = useArgs();
		return (
			<AxisField
				{...args}
				onChange={(v) => {
					update({ value: v });
					args.onChange(v);
				}}
			/>
		);
	},
};
export default meta;
export const OpticalSize: StoryObj<typeof meta> = {};
export const LocalWeight: StoryObj<typeof meta> = {
	args: {
		value: 400,
		compact: true,
		axis: { tag: 'wght', min: 100, max: 900, default: 400 },
	},
};
