import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';

import { CurrentProjectContext } from '@/features/projects/CurrentProjectProvider';
import { createCurrentProjectStore } from '@/features/projects/store';
import { family, localFaces } from './pairing-fixture';
import { Matches } from './RecommendationPanel';

const meta = {
	component: Matches,
	decorators: [
		(Story) => {
			const [store] = useState(() => {
				const store = createCurrentProjectStore();
				store.ready$.set(true);
				return store;
			});
			return (
				<CurrentProjectContext.Provider value={store}>
					<style>{localFaces}</style>
					<Story />
				</CurrentProjectContext.Provider>
			);
		},
	],
	args: {
		family,
	},
} satisfies Meta<typeof Matches>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Companions: Story = {
	render: function Companions(args) {
		const [position, setPosition] = useState<'heading' | 'body'>('body');
		return (
			<Matches {...args} position={position} onPositionChange={setPosition} />
		);
	},
};
