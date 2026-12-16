import { SimpleGrid, Stack } from '@mantine/core';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';

import { SearchField } from '@/design-system/controls/SearchField';
import { FontCardView } from '@/features/discovery/FontCard';
import { SearchBar } from '@/features/discovery/SearchTextInput';
import { cards } from '../fixtures/Discovery';

const meta = {} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const SearchFields: Story = {
	render: function Fields() {
		const [value, set] = useState('');
		return (
			<Stack maw={680}>
				<SearchBar query={value} onSearch={set} />
				<SearchField
					value={value}
					onChange={set}
					label="Search characters"
					placeholder="Search characters"
				/>
				<SearchField
					compact
					label="Search axes"
					placeholder="Search axes"
					value={value}
					onChange={set}
				/>
			</Stack>
		);
	},
};
export const FontCards: Story = {
	render: () => (
		<Stack>
			<SimpleGrid cols={{ base: 1, sm: 2 }}>
				{cards.map((font) => (
					<FontCardView
						key={font.id}
						font={font}
						size={32}
						previewStatus="ready"
						previewText="A new chapter in typography."
						fontFamily={font.fontFamily}
					/>
				))}
			</SimpleGrid>
			{cards.map((font) => (
				<FontCardView
					key={font.id}
					layout="list"
					font={font}
					size={32}
					previewStatus="ready"
					previewText="A new chapter in typography."
					fontFamily={font.fontFamily}
				/>
			))}
		</Stack>
	),
};
