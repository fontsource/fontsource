import type { Meta, StoryObj } from '@storybook/react-vite';

import { GlyphSpecimen } from './GlyphSpecimen';

const meta = {
	title: 'Glyph specimen',
	id: 'features-font-family-glyphspecimen',

	component: GlyphSpecimen,
	args: {
		character: 'g',
		canInspectMetrics: true,
		copied: false,
		showLatinGuides: true,
		style: { fontFamily: 'IBM Plex Sans Variable' },
	},
	decorators: [
		(Story) => (
			<div style={{ width: 260 }}>
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof GlyphSpecimen>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Descender: Story = {};
export const Accented: Story = { args: { character: 'É' } };
export const Copied: Story = { args: { copied: true } };
export const WithoutMetrics: Story = {
	args: { character: '∑', canInspectMetrics: false, showLatinGuides: false },
};
