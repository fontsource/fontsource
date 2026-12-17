import type { Meta, StoryObj } from '@storybook/react-vite';
import { useId, useState } from 'react';

import { RequiredOptionGroup } from './OptionGroup';

const meta: Meta<typeof RequiredOptionGroup> = {
	title: 'Selection/Option group',
	id: 'controls-optiongroup',

	component: RequiredOptionGroup,
	tags: ['autodocs'],
	args: { legend: 'Weights', single: false },
	render: ({ legend, single }) => (
		<Weights key={String(single)} legend={legend} single={single} />
	),
	parameters: {
		controls: { include: ['legend', 'single'] },
		docs: {
			description: {
				component:
					'Use OptionGroup to label related choices such as export formats or character sets. Use RequiredOptionGroup for installation styles, weights and axes: single uses radios, multiple protects the last checked option. The feature owns the allowed combinations.',
			},
		},
	},
};
export default meta;
type Story = StoryObj<typeof meta>;
function Weights({
	legend,
	single = false,
}: {
	legend: string;
	single?: boolean;
}) {
	const [weights, setWeights] = useState([400]);
	return (
		<RequiredOptionGroup
			id={useId()}
			legend={legend}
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
export const Multiple: Story = {};
export const Single: Story = { args: { single: true } };
