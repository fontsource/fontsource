import { SimpleGrid, Stack, Text } from '@mantine/core';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';

import { Workbench } from '../fixtures/Workbench';

const meta = {} satisfies Meta;
export default meta;
export const ExportSettings: StoryObj<typeof meta> = {
	render: () => (
		<SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="xl">
			<Stack>
				<Text fw={600}>Variable font</Text>
				<Workbench panel="export" fixedWeight={450} />
			</Stack>
			<Stack>
				<Text fw={600}>Conversion</Text>
				<Workbench panel="export" preset="converter" />
			</Stack>
			<Stack>
				<Text fw={600}>Batch</Text>
				<Workbench panel="export" source="batch" />
			</Stack>
		</SimpleGrid>
	),
	play: async ({ canvas }) => {
		// Expand the example without moving focus or scrolling past the first controls.
		canvas.getAllByText('Advanced settings')[0].click();
		await expect(
			await canvas.findByRole('slider', { name: 'Export weight' }),
		).toBeVisible();
	},
};
