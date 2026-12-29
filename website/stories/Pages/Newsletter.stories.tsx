import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';

import { NewsletterPage } from '@/components/NewsletterPage';
import { archive, issueDateFormat } from '@/newsletter/issues';

const meta: Meta<typeof NewsletterPage> = {
	component: NewsletterPage,
	args: { issues: archive, onSubscribe: async () => 'requested' as const },
	parameters: { layout: 'fullscreen' },
	beforeEach() {
		sessionStorage.removeItem('fontsource:newsletter-stamp');
	},
};
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const NextStamp: Story = {
	play: async ({ canvas, userEvent }) => {
		await userEvent.click(
			canvas.getByRole('button', { name: /Aa in IBM Plex Sans/ }),
		);
		await expect(
			await canvas.findByRole('button', { name: /Aa in Source Code Pro/ }),
		).toBeVisible();
	},
};

export const HundredIssues: Story = {
	args: {
		issues: Array.from({ length: 100 }, (_, index) => {
			const date = new Date('2026-12-22');
			date.setUTCDate(date.getUTCDate() - index * 14);
			return {
				number: 100 - index,
				date: date.toISOString().slice(0, 10),
				dateLabel: issueDateFormat.format(date),
				title: `Fontsource Digest #${100 - index}`,
			};
		}),
	},
};

export const SearchByNumber: Story = {
	args: HundredIssues.args,
	play: async ({ canvas, userEvent }) => {
		await userEvent.type(canvas.getByRole('searchbox'), '#42');
		await expect(canvas.getByText('1 matching issue')).toBeVisible();
		await expect(canvas.getByRole('link', { name: /^#42 / })).toHaveAttribute(
			'href',
			'/newsletter/42',
		);
	},
};

export const NoMatches: Story = {
	args: HundredIssues.args,
	play: async ({ canvas, userEvent }) => {
		await userEvent.type(canvas.getByRole('searchbox'), '#0');
		await expect(canvas.getByText(/No issues found/)).toBeVisible();
	},
};

export const InvalidEmail: Story = {
	play: async ({ canvas, userEvent }) => {
		await userEvent.type(
			canvas.getByRole('textbox', { name: 'Email address' }),
			'reader',
		);
		await userEvent.click(canvas.getByRole('button', { name: 'Subscribe' }));
		await expect(
			canvas.getByText('Use an address like you@example.com.'),
		).toBeVisible();
	},
};

export const RateLimited: Story = {
	args: { onSubscribe: async () => 'limited' as const },
	play: async ({ canvas, userEvent }) => {
		const email = canvas.getByRole('textbox', { name: 'Email address' });
		await userEvent.type(email, 'reader@example.com');
		await userEvent.click(canvas.getByRole('button', { name: 'Subscribe' }));
		await expect(await canvas.findByText(/Wait a minute/)).toBeVisible();
		await expect(email).toHaveValue('reader@example.com');
	},
};

export const RequestFailed: Story = {
	args: { onSubscribe: async () => 'failed' as const },
	play: async ({ canvas, userEvent }) => {
		const email = canvas.getByRole('textbox', { name: 'Email address' });
		await userEvent.type(email, 'reader@example.com{Enter}');
		await expect(
			await canvas.findByText(/Please try again in a few minutes/),
		).toBeVisible();
		await expect(email).toHaveValue('reader@example.com');
		await expect(
			canvas.getByRole('button', { name: 'Subscribe' }),
		).toBeEnabled();
	},
};

export const ConfirmationRequested: Story = {
	play: async ({ canvas, userEvent }) => {
		await userEvent.type(
			canvas.getByRole('textbox', { name: 'Email address' }),
			'reader@example.com',
		);
		await userEvent.click(canvas.getByRole('button', { name: 'Subscribe' }));
		await expect(await canvas.findByText(/Check your inbox/)).toBeVisible();
	},
};
