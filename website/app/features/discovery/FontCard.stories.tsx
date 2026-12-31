import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';

import { cards } from '../../../stories/fixtures/Discovery';
import { FontCardView } from './FontCard';
import { FontRecommendations } from './FontRecommendations';

const meta = {
	title: 'Font discovery/Font card',
	id: 'features-discovery-fontcard',

	component: FontCardView,
	args: {
		font: cards[0],
		fontFamily: cards[0].fontFamily,
		previewText: 'Where typography meets code.',
		size: 36,
		previewHeight: 168,
		previewStatus: 'ready',
		layout: 'grid',
	},
	decorators: [
		(Story, { args }) => (
			<div style={{ maxWidth: args.layout === 'grid' ? 380 : 960 }}>
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof FontCardView>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Grid: Story = {};
export const Alternative: Story = {
	args: {
		font: { id: 'tinos', family: 'Tinos', variable: false },
		recommendation: { original: 'Times New Roman', kind: 'spacing' },
		previewStatus: 'loading',
	},
};

export const SimilarStyle: Story = {
	args: {
		font: { id: 'jost', family: 'Jost', variable: true },
		recommendation: {
			original: 'Futura',
			kind: 'style',
			reason: 'Similar geometric shapes, but a double-storey “a” by default.',
		},
		previewStatus: 'loading',
	},
};

export const Replacement: Story = {
	args: {
		font: { id: 'arima', family: 'Arima', variable: true },
		recommendation: {
			original: 'Arima Madurai',
			originalId: 'arima-madurai',
			kind: 'replacement',
		},
		previewStatus: 'loading',
	},
};

const recommendationGroup: Story['render'] = (args) =>
	args.recommendation ? (
		<FontRecommendations
			recommendation={args.recommendation}
			layout="grid"
			count={1}
		>
			<FontCardView {...args} />
		</FontRecommendations>
	) : (
		<FontCardView {...args} />
	);

export const Alternatives: Story = {
	...Alternative,
	render: recommendationGroup,
};
export const Replacements: Story = {
	...Replacement,
	render: recommendationGroup,
};

export const StylizedName: Story = {
	args: {
		font: {
			id: 'undefined-medium',
			family: 'Undefined Medium',
			displayName: 'undefined medium',
			variable: false,
		},
	},
};
export const List: Story = { args: { layout: 'list' } };
export const Loading: Story = { args: { previewStatus: 'loading' } };
export const Unavailable: Story = {
	args: { previewStatus: 'unavailable', onRetry: fn() },
};
export const LongName: Story = {
	args: {
		font: {
			...cards[0],
			family: 'A very long family name to check wrapping',
			variable: false,
		},
	},
};
export const RightToLeft: Story = {
	args: {
		sampleLanguage: {
			id: 'ar_Arab',
			language: 'ar',
			script: 'Arab',
			name: 'Arabic',
			direction: 'rtl',
		},
		previewText: 'الخط العربي',
	},
};
