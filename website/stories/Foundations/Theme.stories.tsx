import { Code, Group, Stack, Text, useMantineTheme } from '@mantine/core';
import type { Meta, StoryObj } from '@storybook/react-vite';

const meta = {
	title: 'Foundations/Design tokens',
	id: 'foundations-theme',
	parameters: { layout: 'padded' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const tokens = {
	surface: 'Page and panel backgrounds',
	ink: 'Headings and primary text',
	'ink-soft': 'Secondary text',
	muted: 'Hints and supporting details',
	accent: 'Brand highlights',
	action: 'Links and focus indicators',
	'action-fill': 'Primary button backgrounds',
	danger: 'Error messages',
	'danger-fill': 'Destructive button backgrounds',
	selection: 'Selected items',
	track: 'Slider tracks',
	line: 'Dividers and borders',
	'strong-line': 'Emphasized borders',
};

export const Colors: Story = {
	render: () => (
		<Stack>
			<Text>
				Use semantic colors so the same component works in both themes. Switch
				the toolbar theme to check the pairing.
			</Text>
			{Object.entries(tokens).map(([token, usage]) => (
				<Group key={token}>
					<div
						style={{
							width: 60,
							height: 32,
							background: `var(--fs-${token})`,
							border: '1px solid var(--fs-line)',
						}}
					/>
					<Code>--fs-{token}</Code>
					<Text>{usage}</Text>
				</Group>
			))}
		</Stack>
	),
};
export const Typography: Story = {
	render: function Typography() {
		const theme = useMantineTheme();
		return (
			<Stack>
				<Text>
					Use IBM Plex Sans for the interface and Source Code Pro for code.
					Reserve the selected family for specimens.
				</Text>
				{Object.entries(theme.fontSizes).map(([name, size]) => (
					<div key={name}>
						<Code>
							{name} · {size}
						</Code>
						<Text fz={size}>The quick brown fox jumps over the lazy dog.</Text>
					</div>
				))}
				{(['control', 'label', 'micro'] as const).map((size) => (
					<Text key={size} fz={`var(--fs-type-${size})`}>
						Weight · 400 (Regular) · --fs-type-{size}
					</Text>
				))}
				<Text ff="monospace" style={{ overflowWrap: 'anywhere' }}>
					font-variation-settings: "wght" 450;
				</Text>
			</Stack>
		);
	},
};
export const Geometry: Story = {
	name: 'Spacing and geometry',
	render: function Geometry() {
		const theme = useMantineTheme();
		return (
			<Stack gap="xl">
				<Text>
					Choose a spacing step before adding a custom gap. Use the viewport
					toolbar to check both sides of a breakpoint, starting at 375 px.
				</Text>
				{(['spacing', 'radius', 'shadows', 'breakpoints'] as const).map(
					(scale) => (
						<div key={scale}>
							<Text fw={600} mb="sm">
								{scale}
							</Text>
							<Group gap="lg">
								{Object.entries(theme[scale]).map(([key, value]) => (
									<div
										key={key}
										style={{
											padding: 12,
											background: 'var(--fs-surface)',
											border: '1px solid var(--fs-line)',
											borderRadius: scale === 'radius' ? value : 0,
											boxShadow: scale === 'shadows' ? value : undefined,
										}}
									>
										{scale === 'spacing' && (
											<div
												style={{
													width: value,
													height: 8,
													background: 'var(--fs-accent)',
												}}
											/>
										)}
										{key} {scale !== 'shadows' && value}
									</div>
								))}
							</Group>
						</div>
					),
				)}
			</Stack>
		);
	},
};
