import { useValue } from '@legendapp/state/react';
import { TextInput } from '@mantine/core';

import type { SearchState } from './observables';
import classes from './PreviewTextInput.module.css';

export function PreviewTextInput({ state$ }: { state$: SearchState }) {
	const value = useValue(state$.preview.customValue);

	return (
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
			classNames={{ wrapper: classes.wrapper, input: classes.input }}
		/>
	);
}
