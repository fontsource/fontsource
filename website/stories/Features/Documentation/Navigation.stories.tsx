import type { Meta, StoryObj } from '@storybook/react-vite';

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
