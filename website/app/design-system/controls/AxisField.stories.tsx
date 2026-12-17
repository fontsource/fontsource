import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { fn } from 'storybook/test';

import { AxisField } from './AxisField';

const meta: Meta<typeof AxisField> = {
	title: 'Inputs/Axis field',
	id: 'controls-axisfield',

	component: AxisField,
	args: {
		axis: { tag: 'opsz', min: 8, max: 144, default: 14, step: 0.5 },
		onChange: fn(),
	},
	render: function Field(args) {
		const [value, setValue] = useState(args.axis.default);
		return (
			<AxisField
				{...args}
				value={value}
				onChange={(v) => {
					setValue(v);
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
		compact: true,
		axis: { tag: 'wght', min: 100, max: 900, default: 400 },
	},
};
