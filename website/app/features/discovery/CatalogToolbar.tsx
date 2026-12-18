import classes from './Filters.module.css';
import type { SearchState } from './observables';
import { PreviewTextInput } from './PreviewTextInput';
import { SearchBar } from './SearchTextInput';
import { SizeSlider } from './SizeSlider';

export function CatalogToolbar({
	query,
	onSearch,
	state$,
}: {
	query: string;
	onSearch: (value: string) => void;
	state$: SearchState;
}) {
	return (
		<div className={classes.controls}>
			<SearchBar query={query} onSearch={onSearch} />
			<PreviewTextInput state$={state$} />
			<SizeSlider state$={state$} />
		</div>
	);
}
