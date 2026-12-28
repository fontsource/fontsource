import type { Meta, StoryObj } from '@storybook/react-vite';

import { NewsletterIssuePage } from '@/components/NewsletterIssuePage';
import { issues } from '@/newsletter/issues';

const meta = {
	component: NewsletterIssuePage,
	args: { issue: issues[0] },
	parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof NewsletterIssuePage>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
