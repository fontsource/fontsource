import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect } from 'storybook/test';

import { FeaturePicker } from './FeaturePicker';

function Picker() {
	const [search, setSearch] = useState('');
	const [values, setValues] = useState<Record<string, boolean>>({
		pnum: true,
	});
	return (
		<FeaturePicker
			tags={[
				'lnum',
				'onum',
				'tnum',
				'pnum',
				'subs',
				'sups',
				'liga',
				'kern',
				'smcp',
			]}
			values={values}
			onChange={setValues}
			search={search}
			onSearch={setSearch}
		/>
	);
}
const meta = {
	title: 'Feature picker',
	id: 'patterns-featurepicker',
	component: Picker,
} satisfies Meta<typeof Picker>;
export default meta;
export const Numerals: StoryObj<typeof meta> = {
	play: async ({ canvas, userEvent }) => {
		await userEvent.click(canvas.getByText('tnum'));
		await expect(canvas.getByLabelText(/pnum/)).not.toBeChecked();
	},
};
