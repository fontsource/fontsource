import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn } from 'storybook/test';

import { AppShell } from '@/components/layout/AppShell';
import { NewsletterConfirmation } from '@/components/NewsletterConfirmation';
import { Stores } from '../fixtures/Stores';

const meta = {
	component: NewsletterConfirmation,
	args: { state: 'ready', onConfirm: fn(), latestIssue: 3 },
	parameters: { layout: 'fullscreen', route: '/newsletter/confirm' },
	decorators: [
		(Story) => (
			<Stores>
				<div
					style={{
						display: 'flex',
						flexDirection: 'column',
						minHeight: '100vh',
					}}
				>
					<AppShell>
						<Story />
					</AppShell>
				</div>
			</Stores>
		),
	],
} satisfies Meta<typeof NewsletterConfirmation>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Ready: Story = {
	play: async ({ args, canvas, userEvent }) => {
		await userEvent.click(
			canvas.getByRole('button', { name: 'Confirm subscription' }),
		);
		await expect(args.onConfirm).toHaveBeenCalledOnce();
	},
};
export const Pending: Story = { args: { state: 'pending' } };
export const Confirmed: Story = { args: { state: 'confirmed' } };
export const Invalid: Story = { args: { state: 'invalid' } };
export const Failed: Story = { args: { state: 'failed' } };
