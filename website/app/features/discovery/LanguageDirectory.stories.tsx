import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect } from 'storybook/test';

import { SearchField } from '@/design-system/controls/SearchField';
import classes from '@/styles/browse.module.css';
import { searchDirectory } from '@/utils/directory-search';
import { directoryEntries, getLanguagePages } from '@/utils/discovery';
import { discoveryLanguages } from '@/utils/discovery-languages';
import { LanguageDirectory } from './LanguageDirectory';

const counts = Object.fromEntries(
	Object.entries(discoveryLanguages).map(([slug, { id }], index) => [
		id ?? slug,
		10 + index * 7,
	]),
);
const { entries, filters } = directoryEntries(
	getLanguagePages({ languages: counts, subsets: counts }).sort((a, b) =>
		a.label.localeCompare(b.label),
	),
	{ tags: {}, tagGroups: {}, classifications: {} },
	{ ar_Arab: { names: ['العربية'] }, ja_Jpan: { names: ['日本語'] } },
	counts,
);

function DirectoryExample({ initial }: { initial: string }) {
	const [value, setValue] = useState(initial);
	const { matches, filtered } = searchDirectory(entries, value, filters);
	return (
		<div className={classes.content}>
			<div className={classes.toolbar}>
				<SearchField
					label="Find a language"
					placeholder="Find a language"
					value={value}
					onChange={setValue}
					className={classes.search}
				/>
			</div>
			<LanguageDirectory pages={matches} filtered={filtered} />
		</div>
	);
}

const meta = {
	component: DirectoryExample,
	args: { initial: '' },
} satisfies Meta<typeof DirectoryExample>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Alphabetical: Story = {};
export const Filtered: Story = {
	play: async ({ canvas, userEvent }) => {
		await userEvent.type(
			canvas.getByRole('searchbox'),
			'traditional chinese fonts',
		);
		await expect(
			canvas.getByRole('link', { name: /Chinese \(Traditional\)/ }),
		).toHaveAttribute('href', '/languages/chinese-traditional');
		await expect(canvas.queryByRole('navigation')).not.toBeInTheDocument();
	},
};
