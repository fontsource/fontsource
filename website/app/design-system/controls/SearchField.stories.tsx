import type { Meta, StoryObj } from '@storybook/react-vite';
import { useArgs } from 'storybook/preview-api';

import { SearchField } from './SearchField';

const meta: Meta<typeof SearchField> = {
	title: 'Inputs/Search field',
	id: 'controls-searchfield',

	parameters: {
		docs: {
			description: {
				component:
					'Filter a local list of glyphs, languages, axes or OpenType features. Use compact in an inspector. Supply a persistent accessible label and keep filtering in the caller. Use the dedicated catalog or quick search for remote results and suggestions.',
			},
		},
	},
	component: SearchField,
	tags: ['autodocs'],
	args: {
		value: '',
		label: 'Find a language',
		placeholder: 'Search languages',
		compact: false,
	},
	render: function Filter(args) {
		const [, update] = useArgs();
		return <SearchField {...args} onChange={(value) => update({ value })} />;
	},
};
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
export const Compact: Story = {
	args: { label: 'Search axes', placeholder: 'Search axes', compact: true },
};
export const Filtered: Story = { args: { value: 'English' } };
export const Disabled: Story = { args: { disabled: true } };
