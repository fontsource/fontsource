import type { FontInspectionAxis } from '@fontsource-utils/core/inspection';
import { useDebouncedValue, useMediaQuery } from '@mantine/hooks';
import { IconPencil, IconRestore } from '@tabler/icons-react';
import { type CSSProperties, useEffect, useRef } from 'react';

import { AxisField } from '@/design-system/controls/AxisField';
import { PreviewSamples } from '@/design-system/controls/PreviewSamples';
import { SpecimenEditor } from '@/design-system/controls/SpecimenEditor';
import { CharacterCoverage } from '@/design-system/patterns/CharacterCoverage';
import { useMissingCharacters } from '@/hooks/useMissingCharacters';
import { specimenSettings } from '@/utils/font-preview';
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
	const activeFeatures = { ...original?.features, ...features };
	const { fontVariationSettings, fontFeatureSettings } = specimenSettings(
		axes,
		activeFeatures,
	);
	const style: CSSProperties = {
		fontFamily: font.face ?? 'inherit',
		fontVariationSettings: fontVariationSettings || 'normal',
		fontFeatureSettings: fontFeatureSettings || 'normal',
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
		customText: preview.text,
		setText,
		setSize,
		size: size ?? original?.size ?? (small ? 40 : 76),
		weight,
		axes,
		changeAxis,
		features: activeFeatures,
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
	return (
		<AxisField
			axis={axis}
			compact
			value={spec.axes[axis.tag]}
			onChange={(value) => spec.changeAxis(axis.tag, value)}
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
	const [sample] = useDebouncedValue(text, 300);
	const missing = useMissingCharacters(sample, font.inspection);
	return <CharacterCoverage items={missing} kind="codepoints" />;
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
	useEffect(() => {
		if (linked && error) {
			ref.current?.focus();
			ref.current?.scrollIntoView({ block: 'center' });
		}
	}, [linked, error]);
	return (
		<div className={classes.editor}>
			<SpecimenEditor
				ref={ref}
				bounded
				id="tool-preview-text"
				readOnly={disabled}
				label="Preview text"
				invalid={linked && !!error}
				describedBy={linked ? 'preview-selection-hint' : undefined}
				style={{ ...spec.style, fontSize: spec.size }}
				placeholder="Preview text"
				value={spec.text}
				dir="auto"
				onChange={spec.setText}
			/>
			{linked && error && <p className={classes.warn}>{error}</p>}
			<div className={classes.editorActions}>
				<button
					ref={editRef}
					className={classes.editorAction}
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
				<PreviewSamples
					value={spec.customText}
					onChange={spec.setText}
					disabled={disabled}
				/>
				{spec.canReset && (
					<button
						type="button"
						className={classes.editorAction}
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
