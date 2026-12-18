import { Textarea } from '@mantine/core';
import type { CSSProperties, Ref } from 'react';

import classes from './SpecimenEditor.module.css';

interface SpecimenProps {
	label: string;
	value: string;
	onChange: (text: string) => void;
	style: CSSProperties;
	ref?: Ref<HTMLTextAreaElement>;
	id?: string;
	dir?: string;
	lang?: string;
	placeholder?: string;
	readOnly?: boolean;
	invalid?: boolean;
	describedBy?: string;
	bounded?: boolean;
}
export function SpecimenEditor({
	label,
	value,
	onChange,
	style,
	invalid,
	describedBy,
	bounded,
	dir,
	lang,
	...input
}: SpecimenProps) {
	// Native sizing measures the actual variable font, including custom axes.
	const nativeSizing =
		bounded &&
		typeof CSS !== 'undefined' &&
		CSS.supports('field-sizing', 'content');
	return (
		<Textarea
			{...input}
			unstyled
			aria-label={label}
			attributes={{
				input: {
					dir,
					lang,
					'aria-invalid': invalid,
					'aria-describedby': describedBy,
				},
			}}
			autosize={!nativeSizing}
			rows={1}
			minRows={nativeSizing ? undefined : 1}
			maxRows={bounded && !nativeSizing ? 5 : undefined}
			classNames={{
				input: `${classes.sample} ${bounded ? classes.bounded : ''}`,
			}}
			styles={{ input: style }}
			value={value}
			spellCheck={false}
			onChange={(event) => onChange(event.currentTarget.value)}
		/>
	);
}
