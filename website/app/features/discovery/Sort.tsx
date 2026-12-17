import { observer, useValue } from '@legendapp/state/react';
import { Group, Text, Tooltip, VisuallyHidden } from '@mantine/core';
import { useSortBy } from 'react-instantsearch';

import { DropdownSimple } from '@/components/Dropdown';
import { IconGrid, IconList } from '@/components/icons';
import { SegmentedField } from '@/design-system/controls/SegmentedField';
import { DEFAULT_SEARCH_INDEX } from '@/utils/algolia-client';
import type { SearchState } from './observables';
import classes from './Sort.module.css';

interface SortProps {
	state$: SearchState;
	count: number;
}

const sortMap: Record<string, string> = {
	[DEFAULT_SEARCH_INDEX]: 'Most Popular',
	prod_NEWEST: 'Last Updated',
	prod_NAME: 'Name',
	prod_RANDOM: 'Random',
};

const numberFormatter = new Intl.NumberFormat('en');

const getSortItems = () => {
	return Object.entries(sortMap).map(([key, label]) => ({
		label,
		value: key,
	}));
};

const Sort = observer(({ count, state$ }: SortProps) => {
	const display = useValue(state$.display);
	const sortItems = getSortItems();

	const { currentRefinement, refine } = useSortBy({
		items: sortItems,
	});

	return (
		<ResultControls
			count={count}
			display={display}
			setDisplay={state$.display.set}
			currentRefinement={currentRefinement}
			refine={refine}
		/>
	);
});
export function ResultControls({
	count,
	display,
	setDisplay,
	currentRefinement,
	refine,
}: {
	count: number;
	display: 'grid' | 'list';
	setDisplay: (value: 'grid' | 'list') => void;
	currentRefinement: string;
	refine: (value: string) => void;
}) {
	const sortItems = getSortItems();
	const sortMenuItems = sortItems.map((item) => {
		return {
			label: item.label,
			value: item.value,
			isRefined: item.value === currentRefinement,
		};
	});

	return (
		<Group className={classes.wrapper} justify="space-between" wrap="nowrap">
			<Text aria-atomic="true" role="status">
				{numberFormatter.format(count)}{' '}
				{count === 1 ? 'font family' : 'font families'}
			</Text>
			<Group>
				<Group visibleFrom="sm">
					<DropdownSimple
						label={sortMap[currentRefinement]}
						items={sortMenuItems}
						refine={refine}
						w={140}
					/>
					<Text span ml="xs" mr={-8} fz={14}>
						Display
					</Text>
					<Tooltip label="Change view" openDelay={600} closeDelay={100}>
						<SegmentedField<'grid' | 'list'>
							aria-label="Display mode"
							density="icon"
							value={display}
							onChange={setDisplay}
							data={[
								{
									label: (
										<>
											<IconGrid
												aria-hidden="true"
												height={20}
												data-active={display === 'grid'}
											/>
											<VisuallyHidden>Grid view</VisuallyHidden>
										</>
									),
									value: 'grid',
								},
								{
									label: (
										<>
											<IconList
												aria-hidden="true"
												height={20}
												data-active={display === 'list'}
											/>
											<VisuallyHidden>List view</VisuallyHidden>
										</>
									),
									value: 'list',
								},
							]}
						/>
					</Tooltip>
				</Group>
			</Group>
		</Group>
	);
}

export { getSortItems, Sort };
