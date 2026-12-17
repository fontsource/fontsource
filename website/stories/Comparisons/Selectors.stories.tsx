import { SimpleGrid, Stack, Text } from '@mantine/core';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect } from 'storybook/test';

import { SegmentedField } from '@/design-system/controls/SegmentedField';
import type { FontToolPreset } from '@/features/font-tools/model';
import { ExportMode } from '@/features/font-tools/WorkbenchSelectors';
import { Workbench } from '../fixtures/Workbench';

const meta = {
	title: 'Components/Selection/Compare selectors',
	id: 'comparisons-selectors',
} satisfies Meta;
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

export const Modes: StoryObj<typeof meta> = {
	render: function Modes() {
		const [mode, setMode] = useState<FontToolPreset>('optimizer');
		return (
			<Stack maw={420}>
				<Text fw={600}>Delivery</Text>
				<SegmentedField
					aria-label="Delivery"
					data={['Package', 'CDN']}
					fullWidth
				/>
				<Text fw={600}>Preview settings</Text>
				<SegmentedField
					aria-label="Preview settings"
					density="compact"
					data={['Typography', 'Variable', 'Features']}
					fullWidth
				/>
				<Text fw={600}>Export</Text>
				<ExportMode mode={mode} changeMode={setMode} disabled={false} />
			</Stack>
		);
	},
};
