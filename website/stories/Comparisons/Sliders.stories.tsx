import { useObservable } from '@legendapp/state/react';
import { SimpleGrid, Stack, Text } from '@mantine/core';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';

import classes from '@/components/font-page/FamilyPreview.module.css';
import { PreviewProvider } from '@/components/font-page/FamilyPreviewContext';
import { PreviewTypographyControls } from '@/components/font-page/FamilyPreviewInspector';
import { createSearchState } from '@/features/discovery/observables';
import { SizeSlider } from '@/features/discovery/SizeSlider';
import { family } from '../fixtures/family';
import { Workbench } from '../fixtures/Workbench';

const meta = {
	title: 'Components/Inputs/Compare sliders',
	id: 'comparisons-sliders',
} satisfies Meta;
export default meta;
export const AllSliders: StoryObj<typeof meta> = {
	render: function Sliders() {
		const state$ = useObservable(createSearchState());
		return (
			<SimpleGrid cols={{ base: 1, md: 2 }} spacing="xl">
				<Stack>
					<Text fw={600} visibleFrom="md">
						Browse
					</Text>
					<SizeSlider state$={state$} />
					<Text fw={600}>Font tools</Text>
					<Workbench panel="inspect" />
					<Workbench panel="export" fixedWeight={550} />
				</Stack>
				<Stack>
					<Text fw={600}>Family preview</Text>
					<PreviewProvider {...family}>
						<div className={classes.drawerContent} style={{ padding: 24 }}>
							<PreviewTypographyControls idPrefix="comparison" />
						</div>
					</PreviewProvider>
				</Stack>
			</SimpleGrid>
		);
	},
	play: async ({ canvas }) => {
		// Expand the example without moving focus or scrolling past the first controls.
		canvas.getByText('Advanced settings').click();
		await expect(
			await canvas.findByRole('slider', { name: 'Export weight' }),
		).toBeVisible();
	},
};
