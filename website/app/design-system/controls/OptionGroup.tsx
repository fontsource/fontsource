import type { ReactNode } from 'react';

import classes from './OptionGroup.module.css';

export function OptionGroup({
	title,
	children,
	describedBy,
	layout = 'stack',
}: {
	title: string;
	children: ReactNode;
	describedBy?: string;
	layout?: 'chips' | 'stack' | 'fields';
}) {
	return (
		<fieldset
			className={`${classes.fieldset} ${layout === 'stack' ? classes.choices : classes[layout]}`}
			aria-describedby={describedBy}
		>
			<legend>{title}</legend>
			{children}
		</fieldset>
	);
}
interface RequiredOptionGroupProps<T extends number | string> {
	description: string;
	id: string;
	legend: string;
	onChange: (value: T) => void;
	options: readonly T[];
	selected: readonly T[];
	single?: boolean;
	toLabel: (value: T) => string;
}

export const RequiredOptionGroup = <T extends number | string>({
	description,
	id,
	legend,
	onChange,
	options,
	selected,
	single,
	toLabel,
}: RequiredOptionGroupProps<T>) => (
	<OptionGroup title={legend} describedBy={`${id}-help`} layout="chips">
		<p className={classes.selectionHelp} id={`${id}-help`}>
			{description}
		</p>
		<div>
			{options.map((option) => {
				const checked = selected.includes(option);
				const inputId = `${id}-${option}`;

				return (
					<label htmlFor={inputId} key={option}>
						<input
							id={inputId}
							type={single ? 'radio' : 'checkbox'}
							name={single ? id : undefined}
							checked={checked}
							disabled={!single && checked && selected.length === 1}
							onChange={() => onChange(option)}
						/>
						<span>{toLabel(option)}</span>
					</label>
				);
			})}
		</div>
	</OptionGroup>
);

export function DependentFields({ children }: { children: ReactNode }) {
	return <div className={classes.dependentFields}>{children}</div>;
}
