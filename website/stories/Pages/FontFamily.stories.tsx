import { VisuallyHidden } from '@mantine/core';
import type { Meta, StoryObj } from '@storybook/react-vite';

import { FamilyAbout } from '@/components/font-page/FamilyAbout';
import { PreviewLayout } from '@/components/font-page/FamilyPreview';
import { PreviewProvider } from '@/components/font-page/FamilyPreviewContext';
import { previewText } from '@/utils/preview-text';
import { about, family } from '../fixtures/family';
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
function familyPreview(
	summary: string,
	styles: { label: string; path: string }[],
): Story {
	return {
		parameters: { route: '/fonts/ibm-plex-sans' },
		render: () => (
			<PreviewProvider {...family}>
				<PreviewLayout
					metadata={family.metadata}
					registry={family.registry}
					summary={summary}
					styles={styles}
				/>
			</PreviewProvider>
		),
	};
}

const sansSerif = { label: 'Sans Serif', path: '/categories/sans-serif' };
const previewStyles = [
	sansSerif,
	{ label: 'Neo Grotesque', path: '/tags/sans/neo-grotesque' },
	{ label: 'Business', path: '/tags/expressive/business' },
	{ label: 'Calm', path: '/tags/expressive/calm' },
];

export const Preview = familyPreview(
	'IBM Plex™ is an international typeface family designed by Mike Abbink, IBM BX&D, in collaboration with Bold Monday, an independent Dutch type foundry.',
	previewStyles,
);
export const ShortSummary = familyPreview('A sans serif.', [sansSerif]);
export const NoTags = familyPreview(
	'IBM Plex Sans is a sans-serif font by IBM.',
	[],
);

// Stress the layout beyond the catalog's current summary and tag limits.
export const LongSummaryManyTags = familyPreview(
	'IBM Plex Sans is part of a type family designed for IBM by Mike Abbink in collaboration with Bold Monday. The family includes sans serif, serif, condensed and monospaced designs, with a range of weights and matching italics for everything from small interface labels to long passages of text and large headlines.',
	[
		...previewStyles,
		{ label: 'Geometric Sans Serif', path: '/tags/sans/geometric' },
		{ label: 'Sophisticated', path: '/tags/expressive/sophisticated' },
		{ label: 'Innovative', path: '/tags/expressive/innovative' },
		{ label: 'Sincere', path: '/tags/expressive/sincere' },
		{ label: 'Active', path: '/tags/expressive/active' },
		{ label: 'Futuristic', path: '/tags/expressive/futuristic' },
	],
);

export const Waterfall: Story = {
	...Preview,
	parameters: { route: '/fonts/ibm-plex-sans?view=waterfall' },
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
				content={about}
				registry={{
					...family.registry,
					project: {
						repository: family.metadata.source,
						homepage: showWebsite ? 'https://www.ibm.com/plex/' : undefined,
					},
				}}
				axisRegistry={{}}
				scriptLabels={{ Latn: 'Latin' }}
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

export const ReservedFontName: Story = {
	render: () => {
		const metadata = {
			...family.metadata,
			id: 'openekkamai',
			family: 'OpenEkkamai',
			source: 'https://github.com/worachetdee/OpenEkkamai',
			variable: false,
			weights: [400],
			version: '6.0.1',
			lastModified: '2026-12-28',
		};
		const sha256 =
			'd6765757620eba69b04049aa8bbf9fe3549266c941aecac86174e04a116a908f';
		return (
			<>
				<VisuallyHidden component="h1">About OpenEkkamai</VisuallyHidden>
				<FamilyAbout
					{...family}
					metadata={metadata}
					content={{
						...about,
						introduction: {
							__html:
								'<p>OpenEkkamai is an open-source sans serif family distributed by Fontsource.</p>',
						},
						specimenText: previewText.language.fallback,
						weightSpecimenText: 'Sphinx',
					}}
					variable={undefined}
					registry={{
						...family.registry,
						id: metadata.id,
						family: metadata.family,
						provider: 'fontsource',
						designer: 'Worachet Deeyai',
						primaryScript: 'Thai',
						sourceModified: metadata.lastModified,
						axes: [],
						provenance: {
							type: 'github',
							repository: 'https://github.com/fontsource/font-files',
							revision: 'f1c7d0c8d24e2f663f6a274d31858192824ddf0a',
							rfn: { agreement: 'RFN-0138' },
						},
						previewSource: sha256,
						sources: [
							{
								sha256,
								filename: 'OpenEkkamai-Regular.ttf',
								path: 'sources/openekkamai/files/OpenEkkamai-Regular.ttf',
								format: 'ttf',
								type: 'static',
								weight: 400,
								style: 'normal',
								size: 43024,
								fontVersion: 'Version 1.001',
							},
						],
						distribution: {
							characters: { type: 'all' },
							static: [{ weight: 400, style: 'normal', source: sha256 }],
						},
					}}
					axisRegistry={{}}
					scriptLabels={{ Latn: 'Latin', Thai: 'Thai' }}
					monthlyUsage={[]}
				/>
			</>
		);
	},
};
