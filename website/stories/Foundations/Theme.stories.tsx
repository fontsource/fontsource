import {
	ActionIcon,
	Button,
	Code,
	Group,
	Stack,
	Text,
	useMantineTheme,
} from '@mantine/core';
import type { Meta, StoryObj } from '@storybook/react-vite';
import {
	IconCopy,
	IconDownload,
	IconPlus,
	IconSearch,
	IconX,
} from '@tabler/icons-react';

const meta = { parameters: { layout: 'padded' } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const tokens = [
	'surface',
	'ink',
	'ink-soft',
	'muted',
	'accent',
	'action',
	'action-fill',
	'danger',
	'danger-fill',
	'selection',
	'track',
	'line',
	'strong-line',
];
export const Colors: Story = {
	render: () => (
		<Stack>
			{tokens.map((token) => (
				<Group key={token}>
					<div
						style={{
							width: 140,
							height: 42,
							background: `var(--fs-${token})`,
							border: '1px solid var(--fs-line)',
						}}
					/>
					<Code>--fs-{token}</Code>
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
				<Text ff="monospace">font-variation-settings: "wght" 450;</Text>
			</Stack>
		);
	},
};
export const Geometry: Story = {
	render: function Geometry() {
		const theme = useMantineTheme();
		return (
			<Stack gap="xl">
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
export const IconsAndFocus: Story = {
	render: () => (
		<Stack align="start">
			<Group>
				{[IconCopy, IconDownload, IconSearch, IconPlus, IconX].map(
					(Icon, i) => (
						<ActionIcon
							key={Icon.displayName}
							aria-label={['Copy', 'Download', 'Search', 'Add', 'Close'][i]}
							variant="subtle"
						>
							<Icon size={18} />
						</ActionIcon>
					),
				)}
			</Group>
			<Group>
				<Button>Download</Button>
				<Button variant="light">Preview</Button>
				<Button variant="default">Cancel</Button>
				<Button disabled>Unavailable</Button>
			</Group>
		</Stack>
	),
};
