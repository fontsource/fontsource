import { observer, useValue } from '@legendapp/state/react';
import { Group } from '@mantine/core';

import { RangeField } from '@/design-system/controls/RangeField';
import type { SearchState } from './observables';
import classes from './SizeSlider.module.css';

interface SizeSliderProps {
	state$: SearchState;
}

const SizeSlider = observer(({ state$ }: SizeSliderProps) => {
	const size = useValue(state$.size);

	return (
		<Group className={classes.wrapper} gap={12} visibleFrom="md" wrap="nowrap">
			<RangeField
				variant="inline"
				label="Preview font size"
				min={0}
				max={100}
				value={size}
				unit="px"
				onChange={state$.size.set}
			/>
		</Group>
	);
});

export { SizeSlider };
