import type { Meta, StoryObj } from '@storybook/react-vite';
import { useArgs } from 'storybook/preview-api';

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
export const Loading: Story = { args: { status: 'loading' } };
export const NoMatches: Story = { args: { query: 'unlisted' } };
export const Failed: Story = { args: { status: 'error' } };
