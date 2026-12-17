import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';

import { FileUpload } from './FileUpload';

const meta = {
	title: 'Font tools/File upload',
	id: 'features-font-tools-fileupload',

	component: FileUpload,
	args: {
		id: 'choose-file',
		onDrop: fn(),
		onReject: fn(),
		compact: false,
		disabled: false,
	},
} satisfies Meta<typeof FileUpload>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Empty: Story = {};
export const AddMore: Story = { args: { compact: true } };
export const Disabled: Story = { args: { disabled: true } };
