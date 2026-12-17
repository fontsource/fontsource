import type { Meta, StoryObj } from '@storybook/react-vite';
import { useArgs } from 'storybook/preview-api';
import { expect } from 'storybook/test';

import { FeaturePicker } from './FeaturePicker';

const meta: Meta<typeof FeaturePicker> = {
	title: 'Feature picker',
	id: 'patterns-featurepicker',
	tags: ['autodocs'],
	parameters: {
		docs: {
			description: {
				component:
					'Use the picker when users need to find and combine OpenType features. Search appears above eight tags. Choosing tabular numerals clears proportional numerals. Use the feature list when the caller manages filtering and conflicts.',
			},
		},
	},
	component: FeaturePicker,
	args: {
		tags: [
			'lnum',
			'onum',
			'tnum',
			'pnum',
			'subs',
			'sups',
			'liga',
			'kern',
			'smcp',
		],
		search: '',
		values: { pnum: true },
	},
	render: function Picker(args) {
		const [, update] = useArgs();
		return (
			<FeaturePicker
				{...args}
				onChange={(values) => update({ values })}
				onSearch={(search) => update({ search })}
			/>
		);
	},
};
export default meta;
export const Numerals: StoryObj<typeof meta> = {
	play: async ({ canvas, userEvent }) => {
		await userEvent.click(canvas.getByText('tnum'));
		await expect(canvas.getByLabelText(/pnum/)).not.toBeChecked();
	},
};
