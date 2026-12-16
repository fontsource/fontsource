import { VisuallyHidden } from '@mantine/core';
import { IconSearch } from '@tabler/icons-react';
import type { ComponentProps } from 'react';

import classes from './SearchField.module.css';

type SearchFieldProps = Omit<
	ComponentProps<'input'>,
	'type' | 'value' | 'onChange' | 'children'
> & {
	label: string;
	compact?: boolean;
	value: string;
	onChange: (value: string) => void;
};

export function SearchField({
	className,
	label,
	compact,
	value,
	onChange,
	...input
}: SearchFieldProps) {
	return (
		<label
			htmlFor={input.id}
			className={`${classes.search} ${className ?? ''}`}
			data-compact={compact || undefined}
		>
			<IconSearch aria-hidden size={16} stroke={1.75} />
			<VisuallyHidden>{label}</VisuallyHidden>
			<input
				{...input}
				type="search"
				autoComplete="off"
				value={value}
				onChange={(event) => onChange(event.currentTarget.value)}
			/>
		</label>
	);
}
