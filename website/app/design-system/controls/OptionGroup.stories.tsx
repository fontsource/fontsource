import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';

import { RequiredOptionGroup } from './OptionGroup';

const meta = {
	title: 'Selection/Option group',
	id: 'controls-optiongroup',

	tags: ['autodocs'],
	parameters: {
		docs: {
			description: {
				component:
					'Use OptionGroup to label related choices such as export formats or character sets. Use RequiredOptionGroup for installation styles, weights and axes: single uses radios, multiple protects the last checked option. The feature owns the allowed combinations.',
			},
		},
	},
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
function Weights({ single = false }: { single?: boolean }) {
	const [weights, setWeights] = useState([400]);
	return (
		<RequiredOptionGroup
			id="weights"
			legend="Weights"
			description={single ? 'Choose one weight.' : 'Keep at least one weight.'}
			options={[300, 400, 500, 600, 700]}
			selected={weights}
			toLabel={String}
			single={single}
			onChange={(v) =>
				setWeights(
					single
						? [v]
						: weights.includes(v)
							? weights.filter((n) => n !== v)
							: [...weights, v],
				)
			}
		/>
	);
}
export const Multiple: Story = {
	render: () => <Weights />,
};
export const Single: Story = { render: () => <Weights single /> };
