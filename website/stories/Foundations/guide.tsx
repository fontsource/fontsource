import type { Meta } from '@storybook/react-vite';

import styles from './guide.module.css';

export const guide = {
	parameters: { layout: 'fullscreen' },
	decorators: [
		(Story, { name }) => (
			<main className={styles.guide}>
				<h1>{name}</h1>
				<Story />
			</main>
		),
	],
} satisfies Meta;
