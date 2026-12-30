import { VisuallyHidden } from '@mantine/core';
import type { Meta, StoryObj } from '@storybook/react-vite';

import { FamilyAbout } from '@/components/font-page/FamilyAbout';
import { PreviewLayout } from '@/components/font-page/FamilyPreview';
import { PreviewProvider } from '@/components/font-page/FamilyPreviewContext';
import { family } from '../fixtures/family';
import { Stores } from '../fixtures/Stores';

const meta = {
	title: 'Pages/Font family',
	id: 'pages-fontfamily',

	parameters: { layout: 'fullscreen' },
	decorators: [
		(Story) => (
			<Stores>
				<main>
					<Story />
				</main>
			</Stores>
		),
	],
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const Preview: Story = {
	parameters: { route: '/fonts/ibm-plex-sans' },
	render: () => (
		<PreviewProvider {...family}>
			<PreviewLayout metadata={family.metadata} registry={family.registry} />
		</PreviewProvider>
	),
};

function deprecatedPreview(
	id: string,
	name: string,
	replacements: { id: string; family: string }[],
): Story {
	const metadata = { ...family.metadata, id, family: name };
	const registry = {
		...family.registry,
		id,
		family: name,
		status: 'deprecated' as const,
		deprecation: { retired: replacements.length > 0, replacements },
	};
	return {
		parameters: { route: `/fonts/${id}` },
		render: () => (
			<PreviewProvider {...family} metadata={metadata} registry={registry}>
				<PreviewLayout metadata={metadata} registry={registry} />
			</PreviewProvider>
		),
	};
}

export const Deprecated = deprecatedPreview('kantumruy', 'Kantumruy', []);
export const Retired = deprecatedPreview('saira-condensed', 'Saira Condensed', [
	{ id: 'saira', family: 'Saira' },
]);
export const MultipleReplacements = deprecatedPreview(
	'sansita-one',
	'Sansita One',
	[
		{ id: 'sansita', family: 'Sansita' },
		{ id: 'sansita-swashed', family: 'Sansita Swashed' },
	],
);

// Use the local specimen font for families with real donation links.
function donationPreview(
	id: string,
	name: string,
	designer: string,
	repository: string,
	donation: { name: string; url: string },
): Story {
	const metadata = { ...family.metadata, id, family: name };
	const registry = {
		...family.registry,
		id,
		family: name,
		designer,
		project: { repository, donation },
	};

	return {
		parameters: { route: `/fonts/${id}` },
		render: () => (
			<PreviewProvider {...family} metadata={metadata} registry={registry}>
				<PreviewLayout metadata={metadata} registry={registry} />
			</PreviewProvider>
		),
	};
}

export const FoundryDonation: Story = donationPreview(
	'archivo',
	'Archivo',
	'Omnibus-Type',
	'https://github.com/googlefonts/Archivo',
	{ name: 'Omnibus-Type', url: 'https://www.paypal.me/OmnibusType' },
);

export const LongDonationName: Story = donationPreview(
	'voskresensky',
	'Voskresensky',
	'Nikita Simmons, Aleksandr Andreev',
	'https://github.com/slavonic/Voskresensky',
	{
		name: 'Slavonic Computing Initiative',
		url: 'https://github.com/sponsors/slavonic',
	},
);

export const About: StoryObj<{ showWebsite: boolean }> = {
	args: { showWebsite: true },
	render: ({ showWebsite }) => (
		<>
			<VisuallyHidden component="h1">
				About {family.metadata.family}
			</VisuallyHidden>
			<FamilyAbout
				{...family}
				registry={{
					...family.registry,
					project: {
						repository: family.metadata.source,
						homepage: showWebsite ? 'https://www.ibm.com/plex/' : undefined,
					},
				}}
				axisRegistry={{}}
				scriptLabels={{ Latn: 'Latin' }}
				taxonomy={{
					classifications: { 'sans-serif': { label: 'Sans Serif' } },
					tags: {},
					tagGroups: {},
				}}
				monthlyUsage={[
					{
						provider: 'npm',
						compact: '45k',
						exact: '45,000',
						unit: 'downloads',
					},
				]}
			/>
		</>
	),
};
