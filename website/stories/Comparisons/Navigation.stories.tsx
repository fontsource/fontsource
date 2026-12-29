import { useValue } from '@legendapp/state/react';
import { Burger } from '@mantine/core';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { IconMail, IconStack2 } from '@tabler/icons-react';
import { useId, useState } from 'react';
import { Link, NavLink } from 'react-router';

import { PreviewLayout } from '@/components/font-page/FamilyPreview';
import { PreviewProvider } from '@/components/font-page/FamilyPreviewContext';
import { HeaderIconBar } from '@/components/layout/Header';
import { QuickSearch } from '@/components/layout/HeaderSearch';
import { IconBar } from '@/components/layout/IconBar';
import { LogoText } from '@/components/logo/LogoText';
import { IconLink } from '@/design-system/controls/IconAction';
import { useCurrentProjectStore } from '@/features/projects/CurrentProjectProvider';
import { cards, Discovery } from '../fixtures/Discovery';
import { family } from '../fixtures/family';
import { Stores } from '../fixtures/Stores';
import { EvolutionFooter, footers } from './Footers';
import styles from './Navigation.module.css';

const pairs = {
	Evolution: footers['B · Two rows'],
	Product: footers['C · Directory'],
	Editorial: footers['D · Index'],
};
type Direction = keyof typeof pairs;

function Search() {
	const [query, setQuery] = useState('');
	return (
		<QuickSearch
			query={query}
			setQuery={setQuery}
			matches={cards
				.filter((card) =>
					card.family.toLowerCase().includes(query.trim().toLowerCase()),
				)
				.map((card) => ({
					objectID: card.id,
					family: card.family,
					category: card.category,
				}))}
			status="ready"
			setMatches={() => {}}
			setStatus={() => {}}
		/>
	);
}

const placements = [
	['Text', 'A · Navigation link'],
	['Icon', 'B · Envelope icon'],
	['Newsletter', 'C · Highlighted Newsletter link'],
	['Digest', 'D · Digest with envelope'],
] as const;
type Placement = (typeof placements)[number][0];
function hasFeature(placement?: Placement) {
	return placement !== undefined && placement !== 'Icon';
}
const mail = <IconMail size={20} stroke={1.8} aria-hidden />;

function Masthead({
	direction,
	home,
	placement,
}: {
	placement?: Placement;
	direction: Direction;
	home: boolean;
}) {
	const navigationId = useId();
	const [opened, setOpened] = useState(false);
	const project = useCurrentProjectStore();
	const count = useValue(() => project.getItems().length);
	const product = direction === 'Product';
	return (
		<header className={styles.header} data-direction={direction}>
			<div className={styles.inner} data-open={opened}>
				<Link to="/" aria-label="Fontsource home" className={styles.logo}>
					<LogoText isHeader />
				</Link>
				<Burger
					className={styles.mobile}
					size="sm"
					aria-label={opened ? 'Close navigation' : 'Open navigation'}
					aria-expanded={opened}
					aria-controls={navigationId}
					opened={opened}
					onClick={() => setOpened(!opened)}
				/>
				{!home && !product && <Search />}
				<nav aria-label="Main" id={navigationId} className={styles.links}>
					<Link to="/" aria-current={home ? 'page' : undefined}>
						Fonts
					</Link>
					<NavLink to="/tools">Tools</NavLink>
					<NavLink to="/docs">Documentation</NavLink>
					{placement === 'Text' && (
						<NavLink to="/newsletter">Newsletter</NavLink>
					)}
					<Link className={styles.mobile} to="/privacy">
						Privacy Policy
					</Link>
				</nav>
				{placement && placement !== 'Text' && (
					<div className={styles.invite}>
						{placement === 'Icon' ? (
							<IconLink to="/newsletter" icon={mail} label="Newsletter" />
						) : (
							<NavLink to="/newsletter">
								{placement === 'Digest' && mail}
								<span>{placement}</span>
							</NavLink>
						)}
					</div>
				)}
				{!home && product && <Search />}
				<div className={styles.controls}>
					{product ? (
						<>
							<Link to="/selected-fonts" className={styles.set}>
								<IconStack2 size={18} aria-hidden />
								Font Set{count ? ` (${count})` : ''}
							</Link>
							<IconBar />
						</>
					) : (
						<HeaderIconBar count={count} />
					)}
				</div>
			</div>
		</header>
	);
}

function Page({
	direction,
	home,
	placement,
}: {
	direction: Direction;
	home: boolean;
	placement?: Placement;
}) {
	return (
		<Stores>
			<div className={styles.page}>
				<Masthead
					key={direction}
					direction={direction}
					home={home}
					placement={placement}
				/>
				{home ? (
					<main className={styles.catalog}>
						<Discovery />
					</main>
				) : (
					<>
						<main>
							<PreviewProvider {...family}>
								<PreviewLayout
									metadata={family.metadata}
									registry={family.registry}
								/>
							</PreviewProvider>
						</main>
						{hasFeature(placement) ? (
							<EvolutionFooter digest />
						) : (
							pairs[direction]
						)}
					</>
				)}
			</div>
		</Stores>
	);
}

const meta = {
	parameters: { layout: 'fullscreen' },
	args: { direction: 'Product' },
	argTypes: {
		direction: { control: 'inline-radio', options: Object.keys(pairs) },
	},
} satisfies Meta<{ direction: Direction }>;
export default meta;
type Story = StoryObj<{ direction: Direction }>;
function Comparison({ home = false }: { home?: boolean }) {
	return (
		<Stores>
			<div className={styles.comparison}>
				{(['Evolution', 'Product', 'Editorial'] as const).map((direction) => (
					<section key={direction} aria-label={direction}>
						<h2>{direction}</h2>
						<Masthead direction={direction} home={home} />
						{!home && pairs[direction]}
					</section>
				))}
			</div>
		</Stores>
	);
}
function NewsletterComparison({ home = false }: { home?: boolean }) {
	return (
		<Stores>
			<div className={styles.comparison}>
				{placements.map(([placement, title]) => (
					<section key={placement}>
						<h2>{title}</h2>
						<Masthead direction="Evolution" home={home} placement={placement} />
						{!home && <EvolutionFooter digest={hasFeature(placement)} />}
					</section>
				))}
			</div>
		</Stores>
	);
}
export const NewsletterPreview: StoryObj<{
	placement: Placement;
	home: boolean;
}> = {
	parameters: { controls: { include: ['placement', 'home'] } },
	args: { placement: 'Text', home: false },
	argTypes: {
		placement: {
			options: placements.map(([key]) => key),
			control: 'inline-radio',
		},
		home: { control: 'boolean' },
	},
	render: ({ placement, home }) => (
		<Page direction="Evolution" placement={placement} home={home} />
	),
};
export const NewsletterHeaders: Story = {
	parameters: { controls: { disable: true } },
	render: () => <NewsletterComparison home />,
};
export const NewsletterPairs: Story = {
	parameters: { route: '/fonts/ibm-plex-sans', controls: { disable: true } },
	render: () => <NewsletterComparison />,
};
export const Pairs: Story = {
	parameters: { route: '/fonts/ibm-plex-sans', controls: { disable: true } },
	render: () => <Comparison />,
};
export const HomepageHeaders: Story = {
	parameters: { controls: { disable: true } },
	render: () => <Comparison home />,
};
export const Catalog: Story = {
	render: ({ direction }) => <Page direction={direction} home />,
};
export const FontFamily: Story = {
	parameters: { route: '/fonts/ibm-plex-sans' },
	render: ({ direction }) => <Page direction={direction} home={false} />,
};
