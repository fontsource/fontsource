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
