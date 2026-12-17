import { SimpleGrid, Stack } from '@mantine/core';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { IconExternalLink, IconX } from '@tabler/icons-react';
import { useState } from 'react';
import { fn } from 'storybook/test';

import { CopyCodeBlock } from '@/components/code/CopyCodeBlock';
import { AxisField } from '@/design-system/controls/AxisField';
import { CopyAction } from '@/design-system/controls/CopyAction';
import { DisclosureSummary } from '@/design-system/controls/DisclosureSummary';
import { IconAction, IconLink } from '@/design-system/controls/IconAction';
import { SearchField } from '@/design-system/controls/SearchField';
import { FeaturePicker } from '@/design-system/patterns/FeaturePicker';
import { Feedback } from '@/design-system/patterns/Feedback';
import { FontCardView } from '@/features/discovery/FontCard';
import { SearchBar } from '@/features/discovery/SearchTextInput';
import { cards } from '../fixtures/Discovery';

const meta = {
	title: 'Patterns/Comparisons',
	id: 'comparisons-patterns',
} satisfies Meta;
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

export const Actions: Story = {
	render: () => (
		<Stack maw={480} align="start">
			<CopyCodeBlock
				label="CSS"
				language="css"
				code="body { font-weight: 450; }"
			/>
			<CopyAction value="font-weight: 450;" label="Copy CSS" />
			<IconAction
				label="Remove Abel"
				icon={<IconX size={18} />}
				onClick={fn()}
			/>
			<IconLink
				label="Fontsource on GitHub"
				href="https://github.com/fontsource/fontsource"
				icon={<IconExternalLink size={18} />}
			/>
		</Stack>
	),
};
export const Typography: Story = {
	render: function Typography() {
		const [weight, setWeight] = useState(450);
		const [values, setValues] = useState<Record<string, boolean>>({});
		const [search, setSearch] = useState('');
		const axis = { tag: 'wght', min: 100, max: 900, default: 400 };
		return (
			<Stack maw={480} gap="lg">
				<AxisField axis={axis} value={weight} onChange={setWeight} />
				<AxisField compact axis={axis} value={weight} onChange={setWeight} />
				<details open>
					<DisclosureSummary>Preview OpenType features</DisclosureSummary>
					<FeaturePicker
						tags={[
							'kern',
							'liga',
							'lnum',
							'onum',
							'tnum',
							'pnum',
							'smcp',
							'sups',
							'subs',
						]}
						values={values}
						onChange={setValues}
						search={search}
						onSearch={setSearch}
					/>
				</details>
			</Stack>
		);
	},
};
export const FeedbackStates: Story = {
	render: () => (
		<Stack maw={560}>
			<Feedback>Loading font details…</Feedback>
			<Feedback>No matching fonts.</Feedback>
			<Feedback retry={fn()}>OpenType features couldn’t load.</Feedback>
			<Feedback title="Font results could not load." role="alert" retry={fn()}>
				Check your connection, then try again.
			</Feedback>
		</Stack>
	),
};
