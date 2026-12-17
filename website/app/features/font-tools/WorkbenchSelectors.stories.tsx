import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';

import { font, staticFont, ToolPanel } from '../../../stories/fixtures/tools';
import {
	defaultOutput,
	type FontToolPreset,
	resolvePreview,
	type ToolPreview,
} from './model';
import { ExportMode, SourceSelector } from './WorkbenchSelectors';

const meta = {
	title: 'Font tools/Workbench selectors',
	id: 'features-font-tools-workbenchselectors',

	decorators: [
		(Story) => (
			<ToolPanel>
				<Story />
			</ToolPanel>
		),
	],
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
function Sources({ duplicate = false, single = false }) {
	const [preview, setPreview] = useState<ToolPreview>({});
	const readySources = single
		? [font]
		: [font, duplicate ? { ...staticFont, file: font.file } : staticFont];
	const { current } = resolvePreview(
		readySources,
		preview,
		defaultOutput('optimizer'),
	);
	return <SourceSelector {...{ current, preview, setPreview, readySources }} />;
}
export const Identity: Story = { render: () => <Sources single /> };
export const Files: Story = { render: () => <Sources /> };
export const DuplicateNames: Story = { render: () => <Sources duplicate /> };
export const Mode: Story = {
	render: function Mode() {
		const [mode, changeMode] = useState<FontToolPreset>('optimizer');
		return <ExportMode mode={mode} changeMode={changeMode} disabled={false} />;
	},
};
