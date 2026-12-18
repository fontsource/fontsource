import {
	Button,
	Group,
	luminance,
	Stack,
	Text,
	TextInput,
} from '@mantine/core';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { IconRotate } from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';
import { expect } from 'storybook/test';

import { AxisField } from '@/design-system/controls/AxisField';
import { CopyAction } from '@/design-system/controls/CopyAction';
import { IconAction } from '@/design-system/controls/IconAction';
import { SearchField } from '@/design-system/controls/SearchField';
import { SegmentedField } from '@/design-system/controls/SegmentedField';
import { Feedback } from '@/design-system/patterns/Feedback';
import { FavoriteButton } from '@/features/collections/FavoriteButton';
import { metadata } from '../fixtures/family';
import { Stores } from '../fixtures/Stores';
import { guide } from './guide';

const meta = { ...guide } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function ContrastPair({
	ink,
	surface,
	minimum = 4.5,
}: {
	ink: string;
	surface: string;
	minimum?: number;
}) {
	const ref = useRef<HTMLSpanElement>(null);
	const [ratio, setRatio] = useState<number>();
	useEffect(() => {
		// Mantine applies the selected color scheme after its children mount.
		const frame = requestAnimationFrame(() => {
			if (!ref.current) {
				return;
			}
			const style = getComputedStyle(ref.current);
			const a = luminance(style.color);
			const b = luminance(style.backgroundColor);
			setRatio((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05));
		});
		return () => cancelAnimationFrame(frame);
	}, []);

	return (
		<Group justify="space-between" gap="xs">
			<span
				ref={ref}
				style={{
					padding: '8px 12px',
					color: ink === 'white' ? 'white' : `var(--fs-${ink})`,
					background: `var(--fs-${surface})`,
				}}
			>
				{minimum === 3 ? (
					<span
						aria-hidden
						style={{
							display: 'block',
							width: 100,
							height: 4,
							background: 'currentColor',
						}}
					/>
				) : (
					`${ink} on ${surface}`
				)}
			</span>
			<Text ff="monospace" size="sm">
				{minimum === 3 && 'Track · '}
				{ratio !== undefined &&
					`${ratio.toFixed(2)}:1 · ${ratio >= minimum ? 'Pass' : 'Fail'}`}
			</Text>
		</Group>
	);
}

export const Contrast: Story = {
	render: (_, { globals }) => {
		return (
			<Stack key={globals.theme} maw={510} gap="sm">
				<Text>
					Switch themes to check the rendered colors. Normal text needs 4.5:1
					and a slider track needs 3:1 against its surface.
				</Text>
				{['ink', 'ink-soft', 'muted', 'action', 'danger'].map((ink) => (
					<ContrastPair key={ink} ink={ink} surface="surface" />
				))}
				<ContrastPair ink="action" surface="selection" />
				<ContrastPair ink="white" surface="action-fill" />
				<ContrastPair ink="white" surface="danger-fill" />
				<ContrastPair ink="track" surface="surface" minimum={3} />
			</Stack>
		);
	},
	play: async ({ canvas }) => {
		await expect(await canvas.findAllByText(/· Pass$/)).toHaveLength(9);
	},
};

export const KeyboardAndFocus: Story = {
	render: function KeyboardAndFocus() {
		const [query, setQuery] = useState('');
		const [weight, setWeight] = useState(400);
		return (
			<Stack maw={440} gap="lg">
				<Text>
					Tab through the controls. Use arrow keys to change the preview or
					weight. The number field and slider should agree.
				</Text>
				<SearchField
					label="Search fonts"
					placeholder="Search fonts"
					value={query}
					onChange={setQuery}
				/>
				<SegmentedField
					aria-label="Preview"
					data={['Sentence', 'Paragraph', 'Waterfall']}
				/>
				<AxisField
					axis={{
						tag: 'wght',
						name: 'Weight',
						min: 100,
						max: 900,
						default: 400,
						step: 1,
					}}
					value={weight}
					onChange={setWeight}
				/>
				<Group>
					<IconAction
						label="Reset weight"
						icon={<IconRotate size={18} />}
						onClick={() => setWeight(400)}
					/>
					<Button disabled>Download</Button>
				</Group>
			</Stack>
		);
	},
	play: async ({ canvas, userEvent }) => {
		const slider = canvas.getByRole('slider', { name: 'Weight' });
		slider.focus();
		await userEvent.keyboard('{ArrowRight}');
		await expect(slider).toHaveAttribute('aria-valuenow', '401');
		await expect(
			canvas.getByRole('spinbutton', { name: 'Weight' }),
		).toHaveAttribute('aria-valuenow', '401');
		await userEvent.tab();
		await expect(
			canvas.getByRole('button', { name: 'Reset weight' }),
		).toHaveFocus();
		await userEvent.keyboard('{Enter}');
		await expect(slider).toHaveAttribute('aria-valuenow', '400');
	},
};

export const TouchTargets: Story = {
	render: () => (
		<Stack maw={480} gap="lg">
			<Text>
				Dashed squares mark the 44 px touch target. Compare the controls with a
				mouse and a coarse pointer, then try each option.
			</Text>
			{(['standard', 'compact'] as const).map((density) => (
				<Group key={density} gap="sm">
					<div
						aria-hidden
						style={{
							width: 'var(--fs-target-size)',
							height: 'var(--fs-target-size)',
							border: '1px dashed var(--fs-muted)',
						}}
					/>
					<SegmentedField
						aria-label={`Delivery (${density})`}
						density={density}
						data={['Package', 'CDN']}
					/>
				</Group>
			))}
		</Stack>
	),
};

export const FieldSpacing: Story = {
	render: () => (
		<Stack gap="xl" maw={400}>
			<Text>
				Keep the label, hint and error next to their input. Leave more space
				before the next setting.
			</Text>
			<Stack gap="sm">
				<TextInput
					label="Collection name"
					defaultValue="Headings"
					error="A collection with this name already exists."
				/>
				<TextInput
					label="Preview text"
					description="Try a word in your language."
					defaultValue="Bücher · βιβλία · 本"
				/>
			</Stack>
			<Button disabled>Save collection</Button>
		</Stack>
	),
};

export const Announcements: Story = {
	render: function Announcements() {
		const [query, set] = useState('');
		const fonts = ['Abel', 'Alegreya', 'IBM Plex Sans'].filter((name) =>
			name.toLowerCase().includes(query.toLowerCase()),
		);
		return (
			<Stack maw={420}>
				<Text>
					Filter the list, then copy the declaration. Listen for the result
					count and clipboard feedback without a focus change.
				</Text>
				<SearchField
					label="Filter fonts"
					placeholder="Filter fonts"
					value={query}
					onChange={set}
				/>
				<Feedback>
					{fonts.length === 1
						? '1 matching font'
						: `${fonts.length} matching fonts`}
				</Feedback>
				<Text>{fonts.join(', ')}</Text>
				<CopyAction value="font-weight: 450;" label="Copy CSS" />
			</Stack>
		);
	},
};
export const ReducedMotion: Story = {
	render: () => (
		<Stores>
			<Stack align="start" maw={440}>
				<Text>
					Toggle the heart with Space. With reduced motion enabled, the fill
					should change without the bounce.
				</Text>
				<FavoriteButton font={metadata} />
			</Stack>
		</Stores>
	),
};
export const ZoomAndReflow: Story = {
	render: function Reflow() {
		const [retry, set] = useState(false);
		return (
			<Stack maw={320}>
				<Text>
					At 320 CSS pixels, check that long labels wrap and the retry button
					stays visible. Repeat at 400% browser zoom on a wide screen.
				</Text>
				{retry ? (
					<Feedback>Font details loaded.</Feedback>
				) : (
					<Feedback
						role="alert"
						title="Couldn’t load font details"
						retry={() => set(true)}
					>
						Check your connection and try again.
					</Feedback>
				)}
				<CopyAction
					label="Copy variable font CSS for IBM Plex Sans"
					value="font-weight: 100 700;"
				/>
			</Stack>
		);
	},
};
