import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';

import { Breadcrumbs } from '@/components/docs/Breadcrumbs';
import { LeftSidebar } from '@/components/docs/LeftSidebar';
import { Pager } from '@/components/docs/Pager';
import { TocNavigation } from '@/components/docs/Toc';

const previous = { name: 'Getting started', url: '/docs/getting-started' };
const next = { name: 'Variable fonts', url: '/docs/variable' };
const meta = {} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const Trail: Story = {
	render: () => (
		<Breadcrumbs items={[{ name: 'Docs', url: '/docs' }, previous, next]} />
	),
};
export const Pagination: Story = {
	render: () => <Pager pager={{ previous, next }} />,
};
export const Sidebar: Story = {
	render: () => (
		<LeftSidebar
			tree={{
				name: 'Docs',
				children: [
					{
						type: 'folder',
						name: 'Introduction',
						children: [
							{ type: 'page', ...previous },
							{ type: 'page', ...next },
						],
					},
				],
			}}
		/>
	),
};
const reference = '/docs/api/reference';
const packages = `${reference}/listPublishedPackages`;
const resolve = `${reference}/resolveFontPackages`;

export const ApiSidebar: Story = {
	parameters: { route: resolve },
	render: () => (
		<div style={{ width: 260 }}>
			<LeftSidebar
				tree={{
					name: 'Docs',
					children: [
						{
							type: 'folder',
							name: 'API',
							children: [
								{ type: 'separator', name: 'API Guides' },
								{
									type: 'page',
									name: 'API Overview',
									url: '/docs/api/introduction',
								},
								{
									type: 'folder',
									name: 'API Reference',
									children: [
										{ type: 'page', name: 'All Endpoints', url: reference },
										{ type: 'separator', name: 'Packages' },
										{
											type: 'page',
											name: 'List Published Packages',
											url: packages,
										},
										{
											type: 'page',
											name: 'Resolve Font Packages',
											url: resolve,
										},
									],
								},
							],
						},
					],
				}}
				endpoints={{
					[packages]: { method: 'GET', label: 'Published Packages' },
					[resolve]: { method: 'POST', label: 'Resolve Font Packages' },
				}}
			/>
		</div>
	),
	play: async ({ canvas }) => {
		await expect(
			canvas.getByRole('link', { name: 'POST Resolve Font Packages' }),
		).toHaveAttribute('aria-current', 'page');
		await expect(
			canvas.getByRole('link', { name: 'GET Published Packages' }),
		).toBeVisible();
	},
};

export const ApiGuide: Story = {
	...ApiSidebar,
	parameters: { route: '/docs/api/introduction' },
	play: async ({ canvas }) => {
		await expect(
			canvas.getByRole('link', { name: 'All Endpoints' }),
		).toBeVisible();
		await expect(
			canvas.getByRole('link', { name: 'POST Resolve Font Packages' }),
		).toBeVisible();
	},
};

export const Contents: Story = {
	render: () => (
		<TocNavigation
			toc={[
				{ title: 'Install', depth: 2, url: '#install' },
				{ title: 'React', depth: 3, url: '#react' },
				{ title: 'Usage', depth: 2, url: '#usage' },
			]}
			editUrl="#edit"
		/>
	),
};
