import type { Meta, StoryObj } from '@storybook/react-vite';

import { CatalogHeading } from '@/features/discovery/CatalogHeading';
import { FontIndex } from '@/features/discovery/FontIndex';
import { tagDiscoveryContent } from '@/utils/discovery-content';
import { Discovery } from '../fixtures/Discovery';

const meta = {
	component: Discovery,
	render: (args) => (
		<Discovery key={`${args.status}:${args.layout}`} {...args} />
	),
} satisfies Meta<typeof Discovery>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Grid: Story = {
	render: () => (
		<>
			<CatalogHeading />
			<Discovery />
		</>
	),
};

export const Styles: Story = {
	render: () => (
		<CatalogHeading
			page={{
				heading: 'Cute Fonts',
				intro: tagDiscoveryContent['expressive/cute'].intro,
				related: [
					{ path: '/tags/expressive/playful', label: 'Playful' },
					{ path: '/tags/expressive/happy', label: 'Happy' },
					{ path: '/tags/script/handwritten', label: 'Handwritten' },
				],
			}}
		/>
	),
};

export const Alphabetical: Story = {
	render: () => (
		<FontIndex
			letter="i"
			letters={[...'abcdefghijklmnopqrstuvwxyz', 'other']}
			fonts={[
				{ id: 'ibm-plex-mono', name: 'IBM Plex Mono' },
				{ id: 'ibm-plex-sans', name: 'IBM Plex Sans' },
				{ id: 'ibm-plex-serif', name: 'IBM Plex Serif' },
				{ id: 'instrument-serif', name: 'Instrument Serif' },
				{ id: 'inter', name: 'Inter' },
			]}
		/>
	),
};

export const List: Story = { args: { layout: 'list' } };

export const Loading: Story = { args: { status: 'loading' } };
export const NoResults: Story = { args: { status: 'empty' } };
export const Unavailable: Story = { args: { status: 'failed' } };
