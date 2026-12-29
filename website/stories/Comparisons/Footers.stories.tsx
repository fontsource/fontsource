import type { Meta, StoryObj } from '@storybook/react-vite';

import { Footer } from '@/components/layout/Footer';
import { EvolutionFooter, footers } from './Footers';
import styles from './Footers.module.css';

const meta = { parameters: { layout: 'fullscreen' } } satisfies Meta;
export default meta;

const options = Object.entries({ Current: <Footer />, ...footers });

const interactions = [
	['A · Underline only', 'plain'],
	['B · Color and underline', 'links'],
	['C · Color, underline and motion', 'motion'],
] as const;

export const Interactions: StoryObj<typeof meta> = {
	render: () => (
		<div className={styles.gallery}>
			{interactions.map(([title, feedback]) => (
				<section key={title} aria-label={title}>
					<h2>{title}</h2>
					<EvolutionFooter digest feedback={feedback} />
				</section>
			))}
		</div>
	),
};

export const Compare: StoryObj<typeof meta> = {
	render: () => (
		<div className={styles.gallery}>
			{options.map(([title, footer]) => (
				<section key={title} aria-label={title}>
					<h2>{title}</h2>
					{footer}
				</section>
			))}
		</div>
	),
};
