import { Group, Stack, Text, Title } from '@mantine/core';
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
import { CharacterCoverage } from '@/design-system/patterns/CharacterCoverage';
import { FeaturePicker } from '@/design-system/patterns/FeaturePicker';
import { Feedback } from '@/design-system/patterns/Feedback';
import { AddToCollectionMenu } from '@/features/collections/AddToCollectionMenu';
import { FavoriteButton } from '@/features/collections/FavoriteButton';
import { SearchBar } from '@/features/discovery/SearchTextInput';
import { metadata } from '../fixtures/family';
import { Stores } from '../fixtures/Stores';

const meta = {
	title: 'Patterns/Comparisons',
	id: 'comparisons-patterns',
	decorators: [
		(Story, { name }) => (
			<main>
				<Title order={1} size="h2" mb="md">
					{name}
				</Title>
				<Story />
			</main>
		),
	],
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
export const Actions: Story = {
	render: () => (
		<Stack maw={480} gap="lg">
			<div>
				<CopyCodeBlock
					label="Copy CSS"
					language="css"
					code="body { font-weight: 450; }"
				/>
				<Group gap="md" mt="sm">
					<CopyAction value="font-weight: 450;" label="Copy declaration" />
				</Group>
			</div>
			<Stores>
				<Stack gap="xs">
					<Text fw={600}>{metadata.family} actions</Text>
					<Group gap="xs">
						<FavoriteButton font={metadata} />
						<AddToCollectionMenu font={metadata} />
						<IconAction
							disabled
							label={`Remove ${metadata.family}`}
							icon={<IconX size={18} />}
							onClick={fn()}
						/>
						<IconLink
							label="Fontsource on GitHub"
							href="https://github.com/fontsource/fontsource"
							icon={<IconExternalLink size={18} />}
						/>
					</Group>
				</Stack>
			</Stores>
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
			<CharacterCoverage items={['Ж', 'あ', '字']} kind="codepoints" />
			<Feedback retry={fn()}>OpenType features couldn’t load.</Feedback>
			<Feedback title="Font results could not load." role="alert" retry={fn()}>
				Check your connection, then try again.
			</Feedback>
		</Stack>
	),
};
