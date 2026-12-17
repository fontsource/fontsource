import type { Meta, StoryObj } from '@storybook/react-vite';

import { metadata } from '../../../stories/fixtures/family';
import { font } from '../../../stories/fixtures/tools';
import { CharacterExplorer } from './CharacterExplorer';

const meta = {
	title: 'Character explorer',
	id: 'features-font-family-characterexplorer',

	component: CharacterExplorer,
	args: {
		metadata,
		localFace: 'IBM Plex Sans Variable',
		capabilities: font.inspection,
	},
} satisfies Meta<typeof CharacterExplorer>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Latin: Story = {};
export const Limited: Story = {
	args: { capabilities: { ...font.inspection, unicodeRanges: [[65, 90]] } },
};
export const Empty: Story = {
	args: { capabilities: { ...font.inspection, unicodeRanges: [] } },
};
