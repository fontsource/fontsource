import { Group } from '@mantine/core';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';

import { metadata } from '../../../stories/fixtures/family';
import { Stores } from '../../../stories/fixtures/Stores';
import { AddToCollectionMenu } from './AddToCollectionMenu';
import { CollectionFilter } from './CollectionFilter';
import { FavoriteButton } from './FavoriteButton';

const meta = {
	title: 'Collections',
	parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
function Actions({ ready = true }: { ready?: boolean }) {
	const [value, onChange] = useState<string | null>(null);
	return (
		<Stores ready={ready}>
			<Group p="md">
				<FavoriteButton font={metadata} />
				<AddToCollectionMenu font={metadata} />
				<CollectionFilter value={value} onChange={onChange} />
			</Group>
		</Stores>
	);
}
export const Picker: Story = { render: () => <Actions /> };
export const Loading: Story = { render: () => <Actions ready={false} /> };
