import type { Meta, StoryObj } from '@storybook/react-vite';

import { CharacterCoverage } from './CharacterCoverage';

const meta = {
	title: 'Character coverage',
	id: 'patterns-charactercoverage',
	component: CharacterCoverage,
	tags: ['autodocs'],
	args: {
		items: ['Ж', '字', 'あ'],
		children: <a href="/fonts/abel/glyphs">Browse glyphs</a>,
	},
} satisfies Meta<typeof CharacterCoverage>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Missing: Story = {};
export const Symbols: Story = {
	args: {
		kind: 'symbols',
		items: [
			'unknown_symbol_name_that_is_long_enough_to_truncate',
			'star_outline',
			'house',
			'mail',
			'favorite',
			'bookmark',
			'edit',
		],
		children: undefined,
	},
};
export const Codepoints: Story = {
	args: {
		kind: 'codepoints',
		items: ['Ж', '字', 'あ', '✨', 'ä', 'ß', 'א', 'ش', 'ฉ'],
		children: undefined,
	},
};
