import type { Meta, StoryObj } from '@storybook/react-vite';

import { family, metadata } from '../../../stories/fixtures/family';
import { Installation } from './FamilyUse';

const pkg = {
	version: metadata.version,
	metadata: { ...metadata, variable: false },
	legacy: { subsets: ['latin'], unicodeRange: { latin: 'U+0000-00FF' } },
};
const meta = {
	title: 'Installation',

	component: Installation,
	args: { packages: { static: pkg } },
} satisfies Meta<typeof Installation>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Static: Story = {};
export const SingleWeight: Story = {
	args: {
		packages: {
			static: { ...pkg, metadata: { ...pkg.metadata, weights: [400] } },
		},
	},
};

export const CustomCSS: Story = {
	parameters: { route: '/fonts/ibm-plex-sans/use?tab=web&setup=custom' },
	args: {
		packages: {
			static: {
				...pkg,
				manifest: {
					schemaVersion: 1,
					family: metadata.family,
					sourceModified: metadata.lastModified,
					faces: [400, 700].map((weight) => ({
						subset: 'latin',
						sliceIndex: 0,
						weight,
						style: 'normal',
						isVariable: false,
						unicodeRange: 'U+0000-00FF',
						sources: [
							{
								filename: `ibm-plex-sans-latin-${weight}-normal.woff2`,
								format: 'woff2',
							},
						],
					})),
					entrypoints: { 'index.css': [0], '400.css': [0], '700.css': [1] },
				},
			},
		},
	},
};
export const Variable: Story = {
	parameters: { route: '/fonts/ibm-plex-sans/use?tab=web&setup=custom' },
	args: {
		packages: {
			variable: {
				version: metadata.version,
				metadata,
				variable: family.variable,
				manifest: {
					schemaVersion: 1,
					family: metadata.family,
					sourceModified: metadata.lastModified,
					faces: [
						{
							subset: 'latin',
							sliceIndex: 0,
							weight: '100 700',
							axisKey: 'wght',
							style: 'normal',
							isVariable: true,
							unicodeRange: 'U+0000-00FF',
							sources: [
								{
									filename: 'ibm-plex-sans-latin-wght-normal.woff2',
									format: 'woff2',
								},
							],
						},
					],
					entrypoints: { 'index.css': [0], 'wght.css': [0] },
				},
			},
		},
	},
};
