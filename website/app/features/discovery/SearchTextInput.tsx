import { useFocusWithin } from '@mantine/hooks';
import { useState } from 'react';

import { SearchByAlgolia } from '@/components/icons';
import { SearchField } from '@/design-system/controls/SearchField';
import { MAX_SEARCH_QUERY_LENGTH } from '@/utils/search';
import classes from './SearchTextInput.module.css';

const SearchBar = ({
	query,
	onSearch,
}: {
	query: string;
	onSearch: (value: string) => void;
}) => {
	const { ref, focused } = useFocusWithin();
	const [inputValue, setInputValue] = useState(query);

	const onChange = (value: string) => {
		setInputValue(value);
		onSearch(value);
	};

	// Track when the InstantSearch query changes to synchronize it with
	// the React state.
	// We bypass the state update if the input is focused to avoid concurrent
	// updates when typing.
	if (query !== inputValue && !focused) {
		setInputValue(query);
	}

	return (
		<div className={classes.wrapper}>
			<SearchField
				ref={ref}
				className={classes.field}
				value={inputValue}
				onChange={onChange}
				label="Search fonts"
				placeholder="Search fonts"
				autoCorrect="off"
				spellCheck={false}
				maxLength={MAX_SEARCH_QUERY_LENGTH}
			/>
			<SearchByAlgolia height={14} role="img" aria-label="Algolia" />
		</div>
	);
};

export { SearchBar };
