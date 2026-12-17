import type { Meta, StoryObj } from '@storybook/react-vite';
import { useArgs } from 'storybook/preview-api';

import { font, staticFont } from '../../../stories/fixtures/tools';
import { FileList } from './FileList';
import classes from './FontWorkbench.module.css';

const meta: Meta<typeof FileList> = {
	title: 'Font tools/File list',
	id: 'features-font-tools-filelist',

	component: FileList,
	render: function Files(args) {
		const [, update] = useArgs();
		if (!args.sources.length) {
			return <p>No files selected.</p>;
		}
		return (
			<FileList
				{...args}
				onRemove={(id) =>
					update({ sources: args.sources.filter((s) => s.id !== id) })
				}
				onClear={() => update({ sources: [] })}
			/>
		);
	},
	decorators: [
		(Story) => (
			<div className={classes.workspace} style={{ display: 'block' }}>
				<Story />
			</div>
		),
	],
	args: {
		sources: [font, staticFont],
		onRemove: () => {},
		onClear: () => {},
		onFocusFallback: () => {},
		disabled: false,
	},
};
export default meta;
type Story = StoryObj<typeof meta>;
export const Batch: Story = {};
export const DuplicateNames: Story = {
	args: { sources: [font, { ...staticFont, file: font.file }] },
};
export const Inspecting: Story = {
	args: {
		sources: [font, { ...staticFont, inspection: null }],
		disabled: true,
	},
};
export const Failed: Story = {
	args: {
		sources: [
			font,
			{
				...staticFont,
				inspection: null,
				error: 'This file is not a supported font.',
			},
		],
	},
};
export const ManyFiles: Story = {
	args: {
		sources: Array.from({ length: 9 }, (_, i) => ({ ...font, id: i + 1 })),
	},
};
