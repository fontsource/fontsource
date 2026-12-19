import type { Meta, StoryObj } from '@storybook/react-vite';
import { useArgs } from 'storybook/preview-api';

import { SpecimenEditor } from './SpecimenEditor';

const meta: Meta<typeof SpecimenEditor> = {
	title: 'Inputs/Specimen editor',
	id: 'controls-specimeneditor',
	component: SpecimenEditor,
	tags: ['autodocs'],
	args: {
		label: 'Preview text',
		value: 'Letters in motion',
		style: { fontSize: 48, fontWeight: 450 },
		dir: 'auto',
	},
	render: function Sample(args) {
		const [, update] = useArgs();
		return <SpecimenEditor {...args} onChange={(value) => update({ value })} />;
	},
};
export default meta;
type Story = StoryObj<typeof meta>;
export const Variable: Story = {};
export const RightToLeft: Story = {
	args: { lang: 'ar', dir: 'rtl', value: 'أبجدية عربية' },
};
export const Multiline: Story = {
	args: { lang: 'ja', value: '文字のかたち\nひらがなと漢字' },
};
export const Oversized: Story = {
	args: {
		bounded: true,
		style: { fontSize: 128 },
		value: 'Typography at display sizes',
	},
};
export const ReadOnly: Story = { args: { readOnly: true } };
export const Invalid: Story = {
	args: { invalid: true, value: '', describedBy: 'sample-error' },
	decorators: [
		(Story) => (
			<>
				<Story />
				<p id="sample-error">Enter text to select characters for export.</p>
			</>
		),
	],
};
