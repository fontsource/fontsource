import { Button } from '@mantine/core';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useArgs } from 'storybook/preview-api';

import { SearchDialogView } from '@/components/docs/SearchDialog';

const results = [
	{
		id: 'variable',
		type: 'page' as const,
		url: '/docs/variable',
		content: 'Installing <mark>variable</mark> fonts',
		breadcrumbs: ['Guides', 'Getting started'],
	},
];
const meta: Meta<typeof SearchDialogView> = {
	render: function Search(args) {
		const [, update] = useArgs();
		if (!args.open) {
			return (
				<Button onClick={() => update({ open: true })}>
					Search documentation
				</Button>
			);
		}
		return (
			<SearchDialogView
				{...args}
				onClose={() => update({ open: false })}
				onQuery={(query) =>
					update({ query, searchFailed: false, loading: false })
				}
				onRetry={() => update({ searchFailed: false })}
				results={
					args.query.trim().length < 2
						? []
						: args.results.filter((result) =>
								result.content
									.toLowerCase()
									.includes(args.query.trim().toLowerCase()),
							)
				}
			/>
		);
	},
	component: SearchDialogView,
	args: {
		open: true,
		query: 'variable',
		loading: false,
		searchFailed: false,
		results,
		onClose: () => {},
		onQuery: () => {},
		onRetry: () => {},
	},
};
export default meta;
type Story = StoryObj<typeof meta>;
export const Initial: Story = { args: { query: '' } };
export const Loading: Story = { args: { loading: true } };
export const NoMatches: Story = { args: { query: 'unlisted' } };
export const Failed: Story = { args: { searchFailed: true } };
export const Results: Story = {};
export const ApiResults: Story = {
	args: {
		query: 'packages',
		results: [
			{
				id: 'published',
				type: 'page',
				method: 'GET',
				url: '/docs/api/reference/listPublishedPackages',
				content: 'List Published <mark>Packages</mark>',
				breadcrumbs: ['API', 'API Reference'],
			},
			{
				id: 'resolve',
				type: 'page',
				method: 'POST',
				url: '/docs/api/reference/resolveFontPackages',
				content: 'Resolve Font <mark>Packages</mark>',
				breadcrumbs: ['API', 'API Reference'],
			},
		],
	},
};
