import { useMantineTheme } from '@mantine/core';
import type { Meta, StoryObj } from '@storybook/react-vite';

import { guide } from './guide';
import styles from './guide.module.css';

const meta = {
	...guide,
	title: 'Foundations/Design tokens',
	id: 'foundations-theme',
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

export const Typography: Story = {
	render: function Typography() {
		const { fontSizes } = useMantineTheme();
		const samples = [
			['Page title', 'lg', 'Explore fonts', 650],
			['Section title', 'xl', 'Variable axes', 600],
			['Body', 'md', 'Choose a weight and style for your project.', 400],
			['Supporting text', 'sm', 'Includes Latin and Cyrillic subsets.', 400],
			['Caption', 'xs', 'Updated 12 June', 400],
		] as const;
		return (
			<>
				<p className={styles.lead}>
					Use IBM Plex Sans for the interface and Source Code Pro for code.
					Reserve the selected family for specimens.
				</p>
				<dl>
					{samples.map(([role, size, sample, weight]) => (
						<div key={size} className={styles.row}>
							<dt>
								{role} · {size}
							</dt>
							<dd style={{ fontSize: fontSizes[size], fontWeight: weight }}>
								{sample}
							</dd>
						</div>
					))}
					{Object.entries({
						control: 'Add to collection',
						label: 'Weight',
						micro: '400 (Regular)',
					}).map(([size, sample]) => (
						<div className={styles.row} key={size}>
							<dt>
								<code>--fs-type-{size}</code>
							</dt>
							<dd style={{ fontSize: `var(--fs-type-${size})` }}>{sample}</dd>
						</div>
					))}
					<div className={styles.row}>
						<dt>Code · Source Code Pro</dt>
						<dd>
							<code>font-variation-settings: "wght" 450;</code>
						</dd>
					</div>
				</dl>
			</>
		);
	},
};

export const Colors: Story = {
	render: () => (
		<>
			<p className={styles.lead}>
				Choose colors by their role. Switch themes in the toolbar to see how
				each token adapts to its background.
			</p>
			<dl>
				{Object.entries(tokens).map(([token, usage]) => (
					<div className={styles.row} key={token}>
						<dt>
							<span
								className={styles.swatch}
								style={{ background: `var(--fs-${token})` }}
							/>
							<code>--fs-{token}</code>
						</dt>
						<dd>{usage}</dd>
					</div>
				))}
			</dl>
		</>
	),
};

export const Geometry: Story = {
	name: 'Spacing and geometry',
	render: function Geometry() {
		const theme = useMantineTheme();
		return (
			<>
				<p className={styles.lead}>
					Choose a spacing step before adding a custom gap. Use the viewport
					toolbar to check both sides of a breakpoint, starting at 375 px.
				</p>
				<dl>
					{(['spacing', 'radius', 'shadows', 'breakpoints'] as const).map(
						(scale) => (
							<div className={styles.row} key={scale}>
								<dt>{scale}</dt>
								<dd className={styles.scale}>
									{Object.entries(theme[scale]).map(([key, value]) => (
										<div className={styles.step} key={key}>
											{scale === 'spacing' && (
												<span
													style={{
														width: value,
														height: 8,
														background: 'var(--fs-accent)',
													}}
												/>
											)}
											{scale === 'radius' && (
												<span
													className={styles.shape}
													style={{ borderRadius: value }}
												/>
											)}
											{scale === 'shadows' && (
												<span
													className={styles.shape}
													style={{ boxShadow: value }}
												/>
											)}
											<span>
												{key} {scale !== 'shadows' && value}
											</span>
										</div>
									))}
								</dd>
							</div>
						),
					)}
				</dl>
			</>
		);
	},
};
