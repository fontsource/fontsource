import type { Meta, StoryObj } from '@storybook/react-vite';
import { useArgs } from 'storybook/preview-api';
import { expect } from 'storybook/test';

import { QuickSearch } from '@/components/layout/HeaderSearch';

const meta: Meta<typeof QuickSearch> = {
	title: 'Patterns/Quick search',
	id: 'patterns-quicksearch',

	component: QuickSearch,
	args: {
		query: 'Plex',
		status: 'ready',
		matches: [
			{
				objectID: 'ibm-plex-sans',
				family: 'IBM Plex Sans',
				category: 'sans-serif',
			},
			{
				objectID: 'ibm-plex-mono',
				family: 'IBM Plex Mono',
				category: 'monospace',
			},
		],
		setQuery: () => {},
		setMatches: () => {},
		setStatus: () => {},
	},
	render: function Search(args) {
		const [, update] = useArgs();
		return (
			<QuickSearch
				{...args}
				setQuery={(query) => update({ query, status: 'ready' })}
				matches={args.matches.filter((font) =>
					font.family.toLowerCase().includes(args.query.trim().toLowerCase()),
				)}
			/>
		);
	},
	play: async ({ canvas, userEvent }) => {
		await userEvent.click(
			canvas.getByRole('combobox', { name: 'Search fonts' }),
		);
	},
};
export default meta;
type Story = StoryObj<typeof meta>;
export const Suggestions: Story = {};
export const Alternative: Story = {
	render: (args) => <QuickSearch {...args} />,
	args: {
		query: 'Comic Sans',
		matches: [
			{
				objectID: 'comic-relief',
				family: 'Comic Relief',
				category: 'display',
				recommendation: { original: 'Comic Sans', kind: 'spacing' },
			},
			{
				objectID: 'comic-neue',
				family: 'Comic Neue',
				category: 'handwriting',
				recommendation: {
					original: 'Comic Sans',
					kind: 'style',
					reason: 'A handwritten style with smoother curves.',
				},
			},
		],
	},
	play: async (context) => {
		await meta.play?.(context);
		const { canvas } = context;
		await expect(
			canvas.getByRole('option', {
				name: /Comic Relief.*Similar spacing to Comic Sans/,
			}),
		).toBeVisible();
		await expect(
			canvas.getByRole('option', {
				name: /Comic Neue.*Similar in style to Comic Sans/,
			}),
		).toBeVisible();
	},
};
export const Replacement: Story = {
	render: (args) => <QuickSearch {...args} />,
	args: {
		query: 'Source Sans Pro',
		matches: [
			{
				objectID: 'source-sans-3',
				family: 'Source Sans 3',
				category: 'sans-serif',
				recommendation: {
					kind: 'replacement',
					original: 'Source Sans Pro',
					originalId: 'source-sans-pro',
				},
			},
		],
	},
	play: async (context) => {
		await meta.play?.(context);
		await expect(
			context.canvas.getByRole('option', {
				name: /Source Sans 3.*Replacement for Source Sans Pro/,
			}),
		).toBeVisible();
	},
};
export const Loading: Story = { args: { status: 'loading' } };
export const NoMatches: Story = { args: { query: 'unlisted' } };
export const Failed: Story = { args: { status: 'error' } };
