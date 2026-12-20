import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';

import { AxisField } from '@/design-system/controls/AxisField';
import styles from './guide.module.css';

const meta = {
	title: 'Welcome',
	id: 'foundations-introduction',
	parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;

const sections = [
	[
		'Foundations',
		[
			['Typography', 'foundations-theme--typography'],
			['Colors', 'foundations-theme--colors'],
			['Spacing and geometry', 'foundations-theme--geometry'],
			['Icons and focus', 'foundations-theme--icons-and-focus'],
			['Color contrast', 'foundations-accessibility--contrast'],
			['Keyboard navigation', 'foundations-accessibility--keyboard-and-focus'],
			['Announcements', 'foundations-accessibility--announcements'],
			['Motion', 'foundations-accessibility--reduced-motion'],
			['Zoom and reflow', 'foundations-accessibility--zoom-and-reflow'],
		],
	],
	[
		'Compare controls',
		[
			['Catalog toolbar focus', 'features-discovery-filters--toolbar'],
			['Sliders', 'comparisons-sliders--all-sliders'],
			['Selection and modes', 'comparisons-selectors--modes'],
			['Axes and OpenType features', 'comparisons-patterns--typography'],
			['Copy and icon actions', 'comparisons-patterns--actions'],
			['Navigation icon bar', 'patterns-navigation--icon-bar'],
			['Search fields', 'comparisons-patterns--search-fields'],
			['Editable specimens', 'comparisons-patterns--editable-specimens'],
			['Empty states and recovery', 'comparisons-patterns--feedback-states'],
			['Export settings', 'comparisons-selectors--export-settings'],
		],
	],
	[
		'Explore the website',
		[
			['Browse fonts', 'pages-browse--grid'],
			['Font family inspector', 'pages-fontfamily--preview'],
			['Character explorer', 'features-font-family-characterexplorer--latin'],
			[
				'Variable font installation',
				'features-font-family-installation--variable',
			],
			['Font workbench', 'pages-fontworkbench--variable'],
			['Selected fonts', 'pages-selectedfonts--empty'],
		],
	],
] as const;

const weightAxis = {
	tag: 'wght',
	name: 'Weight',
	min: 100,
	max: 700,
	default: 550,
};

export const StartHere: StoryObj<typeof meta> = {
	name: 'Welcome',
	render: function Welcome(_, { globals }) {
		const [weight, setWeight] = useState(weightAxis.default);
		return (
			<main className={styles.guide}>
				<header className={styles.welcome}>
					<div>
						<h1>Welcome to Fontsource</h1>
						<p className={styles.lead}>
							Explore the design system behind the font catalog. Try changing
							the weight of IBM Plex Sans, the typeface we use for the
							interface.
						</p>
					</div>
					<div className={styles.specimen}>
						<div className={styles.glyphs} style={{ fontWeight: weight }}>
							Ag
						</div>
						<AxisField
							compact
							axis={weightAxis}
							value={weight}
							onChange={setWeight}
						/>
					</div>
				</header>
				<nav aria-label="Storybook examples" className={styles.directory}>
					{sections.map(([title, links]) => (
						<section key={title}>
							<h2>{title}</h2>
							{links.map(([label, id]) => (
								<a
									key={id}
									target="_top"
									href={`./?path=/story/${id}&globals=theme:${globals.theme}`}
								>
									{label}
								</a>
							))}
						</section>
					))}
				</nav>
				<p className={styles.note}>
					Use the toolbar to switch themes and viewport sizes. Page examples use
					local data for search, uploads, processing and downloads.
				</p>
			</main>
		);
	},
};
