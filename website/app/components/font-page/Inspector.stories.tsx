import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';

import { family } from '../../../stories/fixtures/family';
import classes from './FamilyPreview.module.css';
import { PreviewProvider } from './FamilyPreviewContext';
import { PreviewInspector } from './FamilyPreviewInspector';

const meta = {
	title: 'Inspector',

	component: PreviewInspector,
	decorators: [
		(Story) => (
			<PreviewProvider {...family}>
				<div
					className={classes.drawerContent}
					style={{ width: '100%', maxWidth: 380, height: 660 }}
				>
					<Story />
				</div>
			</PreviewProvider>
		),
	],
	args: { idPrefix: 'typography', embedded: false },
} satisfies Meta<typeof PreviewInspector>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Typography: Story = {};
export const Axes: Story = {
	play: async ({ canvas, userEvent }) => {
		await userEvent.click(canvas.getByText('Variable'));
		await expect(canvas.getByText('wdth')).toBeVisible();
	},
};
export const Features: Story = {
	play: async ({ canvas, userEvent }) => {
		await userEvent.click(canvas.getByText('Features'));
		await expect(canvas.getByText('liga')).toBeVisible();
	},
};
