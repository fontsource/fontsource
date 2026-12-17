import { SegmentedControl, type SegmentedControlProps } from '@mantine/core';

import classes from './SegmentedField.module.css';

export function SegmentedField<T extends string = string>({
	density = 'standard',
	...props
}: SegmentedControlProps<T> & { density?: 'standard' | 'compact' | 'icon' }) {
	return (
		<SegmentedControl<T>
			{...props}
			classNames={classes}
			data-density={density}
		/>
	);
}
