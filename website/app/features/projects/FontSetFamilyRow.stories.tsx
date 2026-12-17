import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';

import { item } from '../../../stories/fixtures/project';
import { FontSetRow } from './FontSetFamilyRow';

const meta = {
	title: 'Projects/Font set family row',
	id: 'features-projects-fontsetfamilyrow',

	component: FontSetRow,
	args: { item, onRemove: fn(), busy: false },
} satisfies Meta<typeof FontSetRow>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Symbols: Story = {
	args: {
		item: { ...item, classification: 'symbols', previewText: undefined },
	},
};
