import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';

import { artifacts, font, ToolPanel } from '../../../stories/fixtures/tools';
import { Proof } from './Proof';
import { ResultsTable } from './ResultsTable';

const meta = {
	title: 'Font tools/Results table',
	id: 'features-font-tools-resultstable',

	component: ResultsTable,
	decorators: [
		(Story) => (
			<ToolPanel>
				<Story />
			</ToolPanel>
		),
	],
	args: {
		artifacts,
		title: '71% smaller',
		description: '83 KB → 24 KB (WOFF2)',
		onDownload: fn(),
		onDownloadAll: fn(),
	},
} satisfies Meta<typeof ResultsTable>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Package: Story = {};
export const Single: Story = {
	args: {
		artifacts: [artifacts[0]],
		title: 'Conversion complete',
		description: artifacts[0].filename,
	},
};
export const CreatingArchive: Story = { args: { isCreatingZip: true } };
export const Verification: Story = {
	render: (args) => (
		<ResultsTable
			{...args}
			verification={
				<Proof
					source={font}
					result={{
						...font.inspection,
						glyphs: 120,
						features: { gsub: [], gpos: ['kern'] },
					}}
					text="Fontsource"
				/>
			}
		/>
	),
};
export const SingleWebfont: Story = {
	...Verification,
	args: { artifacts: [artifacts[0]] },
};
