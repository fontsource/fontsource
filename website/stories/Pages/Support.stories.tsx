import type { Meta, StoryObj } from '@storybook/react-vite';

import { SupportPage } from '@/components/SupportPage';

const meta = {
	component: SupportPage,
	parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof SupportPage>;
export default meta;
type Story = StoryObj<typeof meta>;

export const GitHub: Story = {};
export const WithKoFi: Story = {
	args: { koFiUrl: '#ko-fi' },
};
