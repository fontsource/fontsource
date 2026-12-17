import { useObservable } from '@legendapp/state/react';
import { Group } from '@mantine/core';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';

import { DropdownCheckbox, DropdownSimple } from '@/components/Dropdown';
import { createSearchState } from './observables';
import { PreviewSelector } from './PreviewTextInput';
import { SizeSlider } from './SizeSlider';
import { getSortItems, ResultControls } from './Sort';

const meta = {
	title: 'Font discovery/Filters',
	id: 'features-discovery-filters',
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function Facets() {
	const [query, search] = useState('');
	const [selected, setSelected] = useState<string[]>([]);
	const [category, refine] = useState('All categories');

	const languages = [
		'English',
		'Japanese',
		'Korean',
		'Arabic',
		'Chinese (Traditional)',
		'Italian',
		'German',
		'Dutch',
		'French',
		'Spanish',
		'Norwegian',
		'Thai',
		'Hindi',
		'Hebrew',
	];
	return (
		<Group gap={4}>
			<DropdownCheckbox
				label={selected.join(', ') || 'Languages'}
				items={languages
					.filter((l) => l.toLowerCase().includes(query.toLowerCase()))
					.map((label) => ({
						label,
						value: label,
						isRefined: selected.includes(label),
					}))}
				searchable
				search={search}
				refine={(v) =>
					setSelected(
						selected.includes(v)
							? selected.filter((i) => i !== v)
							: [...selected, v],
					)
				}
			/>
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
export const PreviewText: Story = {
	render: function Preview() {
		const state$ = useObservable(createSearchState());
		return <PreviewSelector state$={state$} />;
	},
};
export const PreviewSize: Story = {
	render: function Size() {
		const state$ = useObservable(createSearchState());
		return <SizeSlider state$={state$} />;
	},
};
