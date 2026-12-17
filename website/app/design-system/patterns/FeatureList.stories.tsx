import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';

import { enabledByDefaultFeatureTags } from '@/utils/registry';
import { FeatureList } from './FeatureList';

function Features({ tags }: { tags: readonly string[] }) {
	const [values, set] = useState<Record<string, boolean>>({});
	return (
		<div style={{ maxWidth: 380, paddingInline: 8 }}>
			<FeatureList
				tags={tags}
				isEnabled={(tag) => values[tag] ?? enabledByDefaultFeatureTags.has(tag)}
				onChange={(tag, checked) => set({ ...values, [tag]: checked })}
			/>
		</div>
	);
}
const meta = {
	title: 'Feature list',
	id: 'patterns-featurelist',

	tags: ['autodocs'],
	parameters: {
		controls: { include: ['tags'] },
		docs: {
			description: {
				component:
					'Show OpenType switches in the family inspector or Font Tools. Pass the supported tags in display order. The caller decides defaults, applies changes and filters the list. For read-only descriptions use the family metadata list.',
			},
		},
	},
	component: FeatureList,
	render: Features,
	args: { tags: ['liga', 'kern', 'onum', 'smcp'] },
} satisfies Meta<typeof FeatureList>;
export default meta;
type Story = StoryObj<typeof Features>;
export const Common: Story = {};
export const StylisticSets: Story = {
	args: { tags: ['ss01', 'ss02', 'ss03', 'ss04', 'ss05'] },
};
