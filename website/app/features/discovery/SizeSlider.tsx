import { useValue } from '@legendapp/state/react';
import { Group } from '@mantine/core';

import { RangeField } from '@/design-system/controls/RangeField';
import { catalogFontSize } from '@/utils/preview-defaults';
import type { SearchState } from './observables';
import classes from './SizeSlider.module.css';

export function SizeSlider({ state$ }: { state$: SearchState }) {
	const size = useValue(state$.size);

	return (
		<Group className={classes.wrapper} visibleFrom="md">
			<RangeField
				{...catalogFontSize}
				variant="inline"
				value={size}
				onChange={state$.size.set}
			/>
		</Group>
	);
}
