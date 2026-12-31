import type { Meta, StoryObj } from '@storybook/react-vite';

import type { FontPackage } from '@/utils/font-package';
import { family, metadata } from '../../../stories/fixtures/family';
import { Installation } from './FamilyUse';

const version = '6.0.0';
function staticPackage(weights: number[]): FontPackage {
	return {
		version,
		metadata: { ...metadata, version, weights, variable: false },
		manifest: {
			schemaVersion: 1,
			family: metadata.family,
			sourceModified: metadata.lastModified,
			faces: weights.map((weight) => ({
				subset: 'latin',
				sliceIndex: 0,
				weight,
				style: 'normal',
				isVariable: false,
				unicodeRange: 'U+0000-00FF',
				sources: [
					{
						filename: `${metadata.id}-latin-${weight}-normal.woff2`,
						format: 'woff2',
					},
				],
			})),
			entrypoints: {
				'index.css': [0],
				...Object.fromEntries(
					weights.map((weight, index) => [`${weight}.css`, [index]]),
				),
			},
		},
	};
}

const meta = {
	title: 'Installation',
	component: Installation,
	parameters: { route: '/fonts/ibm-plex-sans/use?tab=web' },
	args: {
		registry: family.registry,
		packages: { static: staticPackage([400, 700]) },
	},
} satisfies Meta<typeof Installation>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Download: Story = {
	parameters: { route: '/fonts/ibm-plex-sans/use' },
};
export const Static: Story = {};
export const SingleWeight: Story = {
	args: { packages: { static: staticPackage([400]) } },
};
export const CustomCSS: Story = {
	parameters: { route: '/fonts/ibm-plex-sans/use?tab=web&setup=custom' },
};
export const Variable: Story = {
	parameters: CustomCSS.parameters,
	args: {
		packages: {
			variable: {
				version,
				metadata: { ...metadata, version },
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
