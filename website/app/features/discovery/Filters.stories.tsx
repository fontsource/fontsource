import { useObservable } from '@legendapp/state/react';
import { Group } from '@mantine/core';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, screen } from 'storybook/test';

import { DropdownSimple } from '@/components/Dropdown';
import { LanguagePicker } from '@/components/LanguagePicker';
import { CatalogToolbar } from './CatalogToolbar';
import { createSearchState } from './observables';
import { PreviewTextInput } from './PreviewTextInput';
import { SizeSlider } from './SizeSlider';
import { getSortItems, ResultControls } from './Sort';

const meta = {
	title: 'Font discovery/Filters',
	id: 'features-discovery-filters',
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function Facets() {
	const [selected, setSelected] = useState<string[]>([]);
	const [category, refine] = useState('All categories');

	const languages = [
		['en_Latn', 'English'],
		['es_Latn', 'Spanish', 'Español'],
		['fr_Latn', 'French', 'Français'],
		['ja_Jpan', 'Japanese', '日本語'],
		['ko_Kore', 'Korean'],
		['zh_Hant', 'Chinese (Traditional)', '繁體中文'],
		['bn_Beng', 'Bangla', 'বাংলা'],
		['pt_Latn', 'Portuguese', 'Português'],
		['vi_Latn', 'Vietnamese', 'Tiếng Việt'],
		['ar_Arab', 'Arabic', 'العربية'],
		['zh_Hans', 'Chinese (Simplified)', '简体中文'],
		['nl_Latn', 'Dutch', 'Nederlands'],
		['hi_Deva', 'Hindi', 'हिन्दी'],
		['th_Thai', 'Thai', 'ไทย'],
	].map(([id, name, autonym]) => {
		const [language, script] = id.split('_');
		return { id, name, autonym, language, script };
	});
	return (
		<Group gap={4}>
			<div style={{ width: 250 }}>
				<LanguagePicker
					languages={languages}
					selected={selected}
					refine={(v) =>
						setSelected(
							selected.includes(v)
								? selected.filter((i) => i !== v)
								: [...selected, v],
						)
					}
				/>
			</div>
			<DropdownSimple
				label={category}
				refine={refine}
				items={['All categories', 'Sans Serif', 'Serif', 'Monospace'].map(
					(label) => ({ label, value: label, isRefined: category === label }),
				)}
			/>
		</Group>
	);
}

export const LanguagesAndCategories: Story = { render: () => <Facets /> };
export const Results: Story = {
	render: function Results() {
		const [display, setDisplay] = useState<'grid' | 'list'>('grid');
		const [sort, refine] = useState(getSortItems()[0].value);
		return (
			<ResultControls
				count={42}
				display={display}
				setDisplay={setDisplay}
				currentRefinement={sort}
				refine={refine}
			/>
		);
	},
};
export const Toolbar: Story = {
	render: function Toolbar() {
		const [query, setQuery] = useState('');
		const state$ = useObservable(createSearchState());
		return <CatalogToolbar query={query} onSearch={setQuery} state$={state$} />;
	},
	play: async ({ canvas, userEvent }) => {
		const search = canvas.getByRole('searchbox', { name: 'Search fonts' });
		const preview = canvas.getByRole('textbox', { name: 'Preview text' });
		const samples = canvas.getByRole('button', { name: 'Samples' });
		search.focus();
		await userEvent.tab();
		await expect(preview).toHaveFocus();
		await userEvent.tab();
		await expect(samples).toHaveFocus();
		await userEvent.tab({ shift: true });
		await expect(preview).toHaveFocus();
		await userEvent.tab({ shift: true });
		await expect(search).toHaveFocus();
	},
};
export const PreviewText: Story = {
	render: function Preview() {
		const state$ = useObservable(createSearchState());
		return <PreviewTextInput state$={state$} />;
	},
	play: async ({ canvas, userEvent }) => {
		const menu = canvas.getByRole('button', { name: 'Samples' });
		const input = canvas.getByRole('textbox', { name: 'Preview text' });
		await userEvent.click(menu);
		await userEvent.click(
			await screen.findByRole('menuitemradio', { name: 'Numbers: 0123456789' }),
		);
		await expect(input).toHaveValue('0123456789');
		await userEvent.click(menu);
		await expect(
			await screen.findByRole('menuitemradio', { checked: true }),
		).toHaveTextContent('0123456789');
		await userEvent.click(
			await screen.findByRole('menuitemradio', { name: 'Default' }),
		);
		await expect(input).toHaveValue('');
	},
};
export const PreviewSize: Story = {
	render: function Size() {
		const state$ = useObservable(createSearchState());
		return <SizeSlider state$={state$} />;
	},
};
