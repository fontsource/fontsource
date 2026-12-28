import type { Meta, StoryObj } from '@storybook/react-vite';

import { NewsletterIssuePage } from '@/components/NewsletterIssuePage';
import { issueDateFormat } from '@/newsletter/issues';

const meta = {
	component: NewsletterIssuePage,
	args: {
		issue: {
			number: 1,
			date: '2026-12-22',
			dateLabel: issueDateFormat.format(new Date('2026-12-22')),
			title: 'Fontsource Digest #1',
			body: '## Web typography\n\n[Variable fonts](/docs/getting-started/variable)',
		},
	},
	parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof NewsletterIssuePage>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
