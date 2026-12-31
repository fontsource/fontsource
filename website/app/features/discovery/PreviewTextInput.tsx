import { useValue } from '@legendapp/state/react';
import { TextInput } from '@mantine/core';

import { PreviewSamples } from '@/design-system/controls/PreviewSamples';
import type { SearchState } from './observables';
import classes from './PreviewTextInput.module.css';

export function PreviewTextInput({ state$ }: { state$: SearchState }) {
	const value = useValue(state$.preview.customValue);

	return (
		<div className={classes.wrapper}>
			<TextInput
				aria-label="Preview text"
				placeholder="Preview text"
				dir="auto"
				value={value}
				onChange={(event) =>
					state$.preview.customValue.set(event.currentTarget.value)
				}
				autoComplete="off"
				variant="unstyled"
				classNames={{
					root: classes.field,
					wrapper: classes.field,
					input: classes.input,
				}}
			/>
			<PreviewSamples
				value={value || undefined}
				onChange={(sample) => state$.preview.customValue.set(sample ?? '')}
			/>
		</div>
	);
}
