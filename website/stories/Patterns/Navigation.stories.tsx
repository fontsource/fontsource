import type { Meta, StoryObj } from '@storybook/react-vite';

import { ContentHeader } from '@/components/layout/ContentHeader';
import { Footer } from '@/components/layout/Footer';
import { Header } from '@/components/layout/Header';
import { Stores } from '../fixtures/Stores';

const meta = {
	parameters: { layout: 'fullscreen' },
	decorators: [
		(Story) => (
			<Stores>
				<Story />
			</Stores>
		),
	],
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const MainHeader: Story = { render: () => <Header /> };
export const PageTitle: Story = {
	render: () => (
		<ContentHeader
			title="Font tools"
			description="Inspect, subset and convert fonts in your browser."
		/>
	),
};
export const MainFooter: Story = { render: () => <Footer /> };
