import type { FontInspectionAxis } from '@fontsource-utils/core';
import { Textarea } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { IconPencil, IconRestore } from '@tabler/icons-react';
import { type CSSProperties, useMemo, useRef } from 'react';

import { RangeField } from '@/design-system/controls/RangeField';
import { getAxisLabel } from '@/utils/font-labels';
import {
	createRegistryCodepointMatcher,
	findUnmappedCharacters,
	formatCodepoint,
} from '@/utils/registry';
import type { LoadedFont } from './fonts';
import classes from './Specimen.module.css';
import type { Workbench } from './useFontWorkbench';

export function useSpecimen(
	font: LoadedFont,
	{
		preview,
		previewText: text,
		setPreview,
		editPreview: setText,
	}: Pick<Workbench, 'preview' | 'previewText' | 'setPreview' | 'editPreview'>,
) {
	const small = useMediaQuery('(max-width: 48em)');
	const original = font.registry?.preview;
	const { size, axes: overrides, features = {} } = preview;
	const setSize = (size: number) => setPreview({ ...preview, size });
	const setFeatures = (values: Record<string, boolean>) =>
		setPreview({ ...preview, features: values });
	const { inspection } = font;
	const axes = Object.fromEntries(
		inspection.axes.map((axis) => [
			axis.tag,
			overrides?.[axis.tag] ?? original?.axes[axis.tag] ?? axis.default,
		]),
	);
	const variation =
		Object.entries(axes)
			.map(([key, n]) => `"${key}" ${n}`)
			.join(', ') || 'normal';
	const feature =
		Object.entries({ ...original?.features, ...features })
			.map(([key, on]) => `"${key}" ${Number(on)}`)
			.join(', ') || 'normal';
	const style: CSSProperties = {
		fontFamily: font.face ?? 'inherit',
		fontVariationSettings: variation,
		fontFeatureSettings: feature,
		fontSynthesis: 'none',
		letterSpacing: original?.tracking,
		lineHeight: original?.lineHeight,
		textAlign: original?.alignment,
	};
	const weight = inspection.axes.find((a) => a.tag === 'wght');
	const changeAxis = (tag: string, value: number) =>
		setPreview({ ...preview, axes: { ...overrides, [tag]: value } });
	const reset = () => setPreview({ id: preview.id, text: preview.text });
	return {
		font,
		text,
		setText,
		setSize,
		size: size ?? original?.size ?? (small ? 40 : 76),
		weight,
		axes,
		changeAxis,
		features: { ...original?.features, ...features },
		setFeatures,
		style,
		canReset: size !== undefined || !!overrides || !!preview.features,
		reset,
	};
}
export type Specimen = ReturnType<typeof useSpecimen>;

export function Axis({
	spec,
	axis,
}: {
	spec: Specimen;
	axis: FontInspectionAxis;
}) {
	const fractional =
		axis.tag !== 'ital' &&
		(axis.max - axis.min <= 1 ||
			![axis.min, axis.max, axis.default].every(Number.isInteger));
	return (
		<RangeField
			variant="compact"
			label={getAxisLabel(axis.tag)}
			min={axis.min}
			max={axis.max}
			step={fractional ? 0.01 : 1}
			value={spec.axes[axis.tag] ?? axis.default}
			onChange={(value) => spec.changeAxis(axis.tag, value)}
		/>
	);
}
export function Size({ spec }: { spec: Specimen }) {
	return (
		<RangeField
			variant="compact"
			label="Size"
			unit="px"
			min={8}
			max={300}
			value={spec.size}
			onChange={spec.setSize}
		/>
	);
}
function Missing({
	text,
	font,
}: {
	text: string;
	font: Pick<LoadedFont, 'inspection'>;
}) {
	const supports = useMemo(
		() => createRegistryCodepointMatcher(font.inspection),
		[font.inspection],
	);
	const missing = useMemo(
		() => findUnmappedCharacters(text, font.inspection, supports),
		[text, font.inspection, supports],
	);
	if (!missing.length) {
		return null;
	}
	return (
		<p role="status" className={classes.warn}>
			{missing.length}{' '}
			{missing.length === 1 ? 'character is' : 'characters are'} missing:{' '}
			{missing
				.slice(0, 8)
				.map((c) => `${c} (${formatCodepoint(c.codePointAt(0) ?? 0)})`)
				.join(', ')}
			{missing.length > 8 ? '…' : ''}. Your browser may use another font.
		</p>
	);
}

export function Editor({
	spec,
	disabled,
	linked,
	error,
}: {
	spec: Specimen;
	disabled: boolean;
	linked: boolean;
	error?: string;
}) {
	const ref = useRef<HTMLTextAreaElement>(null);
	const editRef = useRef<HTMLButtonElement>(null);
	// Native sizing measures the actual variable font, including custom axes.
	const nativeSizing = CSS.supports('field-sizing', 'content');
	return (
		<div className={classes.editor}>
			<Textarea
				ref={ref}
				id="tool-preview-text"
				readOnly={disabled}
				aria-label="Preview text"
				attributes={{
					input: {
						'aria-invalid': linked && !!error,
						'aria-describedby': linked ? 'preview-selection-hint' : undefined,
					},
				}}
				variant="unstyled"
				autosize={!nativeSizing}
				rows={1}
				minRows={nativeSizing ? undefined : 1}
				maxRows={nativeSizing ? undefined : 5}
				classNames={{ input: classes.sample }}
				styles={{ input: { ...spec.style, fontSize: spec.size } }}
				placeholder="Type here"
				value={spec.text}
				spellCheck={false}
				dir="auto"
				onChange={(e) => spec.setText(e.currentTarget.value)}
			/>
			<div className={classes.editorActions}>
				<button
					ref={editRef}
					type="button"
					disabled={disabled}
					onClick={() => {
						ref.current?.focus();
						ref.current?.select();
					}}
				>
					<IconPencil size={15} aria-hidden />
					Edit text
				</button>
				{spec.canReset && (
					<button
						type="button"
						aria-label="Reset preview settings"
						onClick={() => {
							spec.reset();
							editRef.current?.focus({ preventScroll: true });
						}}
					>
						<IconRestore size={16} aria-hidden />
						Reset
					</button>
				)}
			</div>
			<Missing font={spec.font} text={spec.text} />
		</div>
	);
}
