import type { Meta, StoryObj } from '@storybook/react-vite';
import { useArgs } from 'storybook/preview-api';

import { ToolPanel } from '../../../stories/fixtures/tools';
import CharacterSelector from './CharacterSelector';
import { defaultOutput } from './model';

const value = defaultOutput('optimizer').characters;
const meta: Meta<typeof CharacterSelector> = {
	title: 'Font tools/Character selector',
	id: 'features-font-tools-characterselector',

	component: CharacterSelector,
	tags: ['autodocs'],
	decorators: [
		(Story) => (
			<ToolPanel>
				<Story />
			</ToolPanel>
		),
	],
	args: { value, canLinkPreview: false, disabled: false, onChange: () => {} },
	render: function Selector(args) {
		const [, update] = useArgs();
		return (
			<CharacterSelector
				{...args}
				onChange={(value) => {
					update({ value });
				}}
			/>
		);
	},
};
export default meta;
type Story = StoryObj<typeof meta>;
export const AllCharacters: Story = {};
export const CharacterSets: Story = {
	args: { value: { ...value, mode: 'subsets', subsets: ['latin', 'greek'] } },
};
export const CustomText: Story = {
	args: { value: { ...value, mode: 'text', text: 'Open type, open web.' } },
};
export const LinkedPreview: Story = {
	args: {
		canLinkPreview: true,
		value: { ...value, mode: 'text', linked: true },
	},
};
export const InvalidSelection: Story = {
	args: {
		value: { ...value, mode: 'subsets' },
		error: 'Choose at least one character set.',
	},
};
export const Disabled: Story = { args: { disabled: true } };
