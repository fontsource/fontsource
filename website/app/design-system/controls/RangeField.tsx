import { NumberInput, Slider } from '@mantine/core';
import { useId } from 'react';

import classes from './RangeField.module.css';

export const RangeField = ({
	id: suppliedId,
	variant = 'editor',
	disabled = false,
	label,
	tag,
	description,
	value,
	min,
	max,
	step = 1,
	onChange,
	unit,
	marks,
	restrictToMarks = false,
	fixed = false,
}: {
	id?: string;
	variant?: 'compact' | 'inline' | 'editor';
	disabled?: boolean;
	label: string;
	tag?: string;
	description?: string;
	value: number;
	min: number;
	max: number;
	step?: number;
	onChange: (value: number) => void;
	unit?: string;
	marks?: Array<{ value: number }>;
	restrictToMarks?: boolean;
	fixed?: boolean;
}) => {
	const generated = useId();
	const id = suppliedId ?? generated;
	const formatValue = (n: number) =>
		`${variant === 'editor' ? Number(n.toFixed(2)) : n}${unit ? ` ${unit}` : ''}`;
	const descriptionId = description ? `${id}-description` : undefined;
	const decimalScale = step < 1 ? String(step).split('.')[1]?.length : 0;
	const setValue = (nextValue: number) => {
		if (Number.isFinite(nextValue)) {
			onChange(Math.min(max, Math.max(min, nextValue)));
		}
	};

	return (
		<div
			className={classes.rangeControl}
			data-variant={variant}
			data-disabled={disabled || undefined}
		>
			<div className={classes.rangeHeading}>
				<div className={classes.rangeLabel}>
					{variant === 'editor' && !fixed ? (
						<label htmlFor={`${id}-value`}>{label}</label>
					) : (
						<span>{label}</span>
					)}
					{tag && <code>{tag}</code>}
				</div>
				{fixed || variant !== 'editor' ? (
					<output
						className={classes.fixedValue}
						aria-label={`${label}: ${formatValue(value)}`}
					>
						{formatValue(value)}
					</output>
				) : (
					<NumberInput
						disabled={disabled}
						id={`${id}-value`}
						className={classes.numberControl}
						classNames={{ input: classes.numberInput }}
						aria-describedby={descriptionId}
						value={value}
						min={min}
						max={max}
						step={step}
						decimalScale={decimalScale}
						suffix={unit ? ` ${unit}` : undefined}
						hideControls
						clampBehavior="strict"
						aria-valuemax={max}
						aria-valuemin={min}
						aria-valuenow={value}
						aria-valuetext={formatValue(value)}
						role="spinbutton"
						onChange={(nextValue) => {
							if (typeof nextValue === 'number') {
								setValue(nextValue);
							}
						}}
					/>
				)}
				{description && (
					<p id={descriptionId} className={classes.controlDescription}>
						{description}
					</p>
				)}
			</div>
			{!fixed && (
				<div className={classes.sliderGroup}>
					<Slider
						disabled={disabled}
						classNames={{ root: classes.slider, bar: classes.sliderBar }}
						color="purple.0"
						size="sm"
						thumbSize={20}
						thumbLabel={description ? `${label}. ${description}` : label}
						thumbValueText={(currentValue) => formatValue(currentValue)}
						label={variant === 'editor' ? formatValue : null}
						min={min}
						max={max}
						step={step}
						marks={marks}
						restrictToMarks={restrictToMarks}
						value={value}
						onChange={setValue}
					/>
					{variant === 'editor' && (
						<div className={classes.rangeBounds} aria-hidden="true">
							<span>{formatValue(min)}</span>
							<span>{formatValue(max)}</span>
						</div>
					)}
				</div>
			)}
		</div>
	);
};
