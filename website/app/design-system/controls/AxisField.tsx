import { getAxisLabel } from '@/utils/font-labels';
import { RangeField } from './RangeField';

interface Axis {
	tag: string;
	min: number;
	max: number;
	default: number;
	name?: string;
	description?: string;
	step?: number;
}
export function AxisField({
	axis,
	id,
	value,
	onChange,
	compact = false,
}: {
	axis: Axis;
	id?: string;
	value?: number;
	onChange: (value: number) => void;
	compact?: boolean;
}) {
	// Uploaded fonts have no package or registry precision.
	const fractional =
		axis.tag !== 'ital' &&
		(axis.max - axis.min <= 1 ||
			![axis.min, axis.max, axis.default].every(Number.isInteger));
	return (
		<RangeField
			id={id}
			variant={compact ? 'compact' : 'editor'}
			label={axis.name || getAxisLabel(axis.tag)}
			tag={compact ? undefined : axis.tag}
			description={axis.description}
			min={axis.min}
			max={axis.max}
			step={axis.step ?? (fractional ? 0.01 : 1)}
			value={value ?? axis.default}
			onChange={onChange}
		/>
	);
}
