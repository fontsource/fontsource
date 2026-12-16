import type { Meta, StoryObj } from '@storybook/react-vite';

import { CopyCodeBlock } from '@/components/code/CopyCodeBlock';
import { PackageManagerCode } from '@/components/code/PackageManagerCode';

const meta = {} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const Install: Story = {
	render: () => <PackageManagerCode cmd="@fontsource-variable/ibm-plex-sans" />,
};
export const ExactVersion: Story = {
	render: () => (
		<PackageManagerCode cmd="@fontsource-variable/ibm-plex-sans@5.3.1" exact />
	),
};
export const Stylesheet: Story = {
	render: () => (
		<CopyCodeBlock
			code='body { font-family: "IBM Plex Sans Variable", sans-serif; }'
			label="CSS"
			language="css"
		/>
	),
};
export const Compact: Story = {
	render: () => (
		<CopyCodeBlock
			compact
			code='import "@fontsource-variable/ibm-plex-sans";'
			label="Import"
			language="js"
		/>
	),
};
