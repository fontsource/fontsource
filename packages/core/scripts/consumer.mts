import { getVariableAxisKeys } from '@fontsource-utils/core';
import { formatAxisValue } from '@fontsource-utils/core/css';
import {
	fontSupportsWeight,
	type inspectFont,
} from '@fontsource-utils/core/inspection';
import {
	type VariableAxisConfig,
	getVariableAxisKeys as variableKeys,
} from '@fontsource-utils/core/variable';

// Consumers can pass inspection data through generic record APIs.
type Inspection = Awaited<ReturnType<typeof inspectFont>>;
type RecordValue<T extends Record<string, unknown>> = T;
type AxisValue<T extends Record<string, string | number>> = T;
const weight: AxisValue<Inspection['axes'][number]> = {
	tag: 'wght',
	min: 100,
	max: 900,
	default: 400,
};
const config: VariableAxisConfig = { wght: weight };
const face: Pick<RecordValue<Inspection>, 'weight'> = { weight };
if (
	!fontSupportsWeight(face, 400) ||
	formatAxisValue(weight) !== '100 900' ||
	getVariableAxisKeys(config).join() !== 'wght' ||
	variableKeys(config).join() !== 'wght'
) {
	throw new Error('Unexpected variable font exports');
}
