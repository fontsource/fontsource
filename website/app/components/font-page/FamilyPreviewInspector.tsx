import { observer, useValue } from '@legendapp/state/react';
import { Drawer } from '@mantine/core';
import { IconRestore } from '@tabler/icons-react';

import { AxisField } from '@/design-system/controls/AxisField';
import { RangeField } from '@/design-system/controls/RangeField';
import { SearchField } from '@/design-system/controls/SearchField';
import { SegmentedField } from '@/design-system/controls/SegmentedField';
import { FeaturePicker } from '@/design-system/patterns/FeaturePicker';
import { Feedback } from '@/design-system/patterns/Feedback';
import { previewFontSize } from '@/utils/preview-defaults';
import { normalizeSearchValue } from '@/utils/search';
import classes from './FamilyPreview.module.css';
import { usePreviewEditor } from './FamilyPreviewContext';
import {
	getActiveAxes,
	getActiveFeatures,
	getActiveFeatureValues,
	getAdjustableAxes,
	getWeightRange,
	type PreviewInspectorSection,
	resetAxes,
	resetCurrentTypography,
	resetFeatures,
	retryFeatures,
	typographyMatches,
	updateCurrentTypography,
} from './FamilyPreviewState';

export const PreviewTypographyControls = observer(() => {
	const model = usePreviewEditor();
	const { mode } = model;
	const typography = useValue(model.state$.typographyByMode[mode]);
	const activeAxes = useValue(() => getActiveAxes(model));
	const { axis, available, min, max } = getWeightRange(
		activeAxes,
		model.metadata.weights,
	);
	const changed = !typographyMatches(typography, model.initialTypography[mode]);

	return (
		<section className={classes.inspectorSection} aria-label="Typography">
			<RangeField
				{...previewFontSize}
				value={typography.size}
				onChange={(size) => updateCurrentTypography(model, { size })}
			/>
			{mode !== 'compare' && (
				<RangeField
					label="Weight"
					description={
						min === max ? 'This family provides one fixed weight.' : undefined
					}
					value={typography.weight}
					min={min}
					max={max}
					step={axis?.step}
					marks={axis ? undefined : available.map((value) => ({ value }))}
					onChange={(weight) => updateCurrentTypography(model, { weight })}
				/>
			)}
			{model.metadata.styles.includes('italic') && (
				<div className={classes.segmentedField}>
					<span>Style</span>
					<SegmentedField
						density="compact"
						fullWidth
						aria-label="Font style"
						value={typography.italic ? 'italic' : 'normal'}
						data={[
							{ label: 'Normal', value: 'normal' },
							{
								label: 'Italic',
								value: 'italic',
							},
						]}
						onChange={(value) =>
							updateCurrentTypography(model, { italic: value === 'italic' })
						}
					/>
				</div>
			)}
			{model.familyKind !== 'symbols' && (
				<>
					<div className={classes.segmentedField}>
						<span>Align</span>
						<SegmentedField<typeof typography.alignment>
							density="compact"
							fullWidth
							aria-label="Text alignment"
							value={typography.alignment}
							data={[
								{ label: 'Start', value: 'start' },
								{ label: 'Center', value: 'center' },
								{ label: 'End', value: 'end' },
							]}
							onChange={(alignment) =>
								updateCurrentTypography(model, { alignment })
							}
						/>
					</div>
					<RangeField
						label="Letter spacing"
						value={typography.tracking}
						min={-10}
						max={40}
						step={0.5}
						unit="px"
						onChange={(tracking) =>
							updateCurrentTypography(model, { tracking })
						}
					/>
					<RangeField
						label="Line height"
						value={Number((typography.size * typography.lineHeight).toFixed(1))}
						min={Number((typography.size * 0.75).toFixed(1))}
						max={Number((typography.size * 2).toFixed(1))}
						step={0.5}
						unit="px"
						onChange={(value) =>
							updateCurrentTypography(model, {
								lineHeight: value / typography.size,
							})
						}
					/>
				</>
			)}
			<div className={classes.sectionHeading} data-typography>
				<button
					type="button"
					aria-label="Reset typography settings"
					title="Reset typography settings"
					disabled={!changed}
					onClick={() => resetCurrentTypography(model)}
				>
					<IconRestore size={18} aria-hidden /> Reset typography
				</button>
			</div>
		</section>
	);
});

const PreviewAxisControls = observer(() => {
	const model = usePreviewEditor();
	const adjustableAxes = useValue(() => getAdjustableAxes(model));
	const axisValues = useValue(model.state$.axisValues);
	const axisQuery = useValue(model.state$.axisQuery);
	const query = normalizeSearchValue(axisQuery);
	const filteredAxes = query
		? adjustableAxes.filter((axis) =>
				normalizeSearchValue(
					`${axis.name} ${axis.tag} ${axis.description ?? ''}`,
				).includes(query),
			)
		: adjustableAxes;
	const changed = adjustableAxes.some(
		(axis) => (axisValues[axis.tag] ?? axis.default) !== axis.default,
	);

	return (
		<section className={classes.inspectorSection}>
			<div className={classes.sectionHeading}>
				<div>
					<h3>Variable axes</h3>
					<span>
						Each axis adjusts part of the font’s design across a continuous
						range.
					</span>
				</div>
				<button
					type="button"
					aria-label="Reset variable axes"
					title="Reset variable axes"
					disabled={!changed}
					onClick={() => resetAxes(model)}
				>
					<IconRestore size={18} aria-hidden />
				</button>
			</div>
			{adjustableAxes.length > 6 && (
				<SearchField
					compact
					label="Search variable axes"
					placeholder="Search axes by name or tag"
					value={axisQuery}
					onChange={model.state$.axisQuery.set}
				/>
			)}
			<div className={classes.controlList}>
				{filteredAxes.map((axis) => (
					<AxisField
						key={axis.tag}
						axis={axis}
						value={axisValues[axis.tag]}
						onChange={(value) =>
							model.state$.axisValues.assign({ [axis.tag]: value })
						}
					/>
				))}
				{filteredAxes.length === 0 && (
					<Feedback>No variable axes match “{axisQuery}”.</Feedback>
				)}
			</div>
		</section>
	);
});

const PreviewFeatureControls = observer(() => {
	const model = usePreviewEditor();
	const {
		tags: featureTags,
		status,
		changed,
	} = useValue(() => getActiveFeatureValues(model));
	const featureValues = useValue(model.state$.featureValues);
	const featureQuery = useValue(model.state$.featureQuery);

	return (
		<section className={classes.inspectorSection}>
			<div className={classes.sectionHeading}>
				<div>
					<h3>OpenType features</h3>
					<span>Control ligatures, alternates, and number styles</span>
				</div>
				{featureTags.length > 0 && (
					<button
						type="button"
						aria-label="Reset OpenType features"
						title="Reset OpenType features"
						disabled={!changed}
						onClick={() => resetFeatures(model)}
					>
						<IconRestore size={18} aria-hidden />
					</button>
				)}
			</div>
			{status === 'loading' && (
				<Feedback>Loading OpenType features for this style…</Feedback>
			)}
			{status === 'failed' && (
				<Feedback retry={() => retryFeatures(model)}>
					OpenType features couldn’t load.
				</Feedback>
			)}
			{status === 'ready' && (
				<FeaturePicker
					tags={featureTags}
					values={featureValues}
					onChange={model.state$.featureValues.set}
					search={featureQuery}
					onSearch={model.state$.featureQuery.set}
				/>
			)}
		</section>
	);
});

const inspectorSections = [
	{
		label: 'Typography',
		value: 'typography',
		Panel: PreviewTypographyControls,
	},
	{ label: 'Variable', value: 'axes', Panel: PreviewAxisControls },
	{ label: 'Features', value: 'features', Panel: PreviewFeatureControls },
] as const;

const PreviewInspector = observer(({ embedded }: { embedded: boolean }) => {
	const model = usePreviewEditor();
	const selected = useValue(model.state$.inspectorSection);
	const available = {
		typography: true,
		axes: useValue(() => getAdjustableAxes(model).length > 0),
		features: useValue(() => {
			const { tags, status } = getActiveFeatures(model);
			return status !== 'ready' || tags.length > 0;
		}),
	};
	const sections = inspectorSections.filter(({ value }) => available[value]);
	const { value, Panel } =
		sections.find((section) => section.value === selected) ??
		inspectorSections[0];
	return (
		<div className={classes.inspectorContent}>
			{embedded && (
				<div className={classes.inspectorHeading}>
					<h2>Preview settings</h2>
				</div>
			)}
			{sections.length > 1 && (
				<div className={classes.inspectorSectionChooser}>
					<SegmentedField<PreviewInspectorSection>
						density="compact"
						fullWidth
						aria-label="Settings section"
						value={value}
						data={sections}
						onChange={model.state$.inspectorSection.set}
					/>
				</div>
			)}
			<div key={value} className={classes.inspectorScroll}>
				<Panel />
			</div>
		</div>
	);
});

const PreviewDrawer = observer(() => {
	const model = usePreviewEditor();
	const opened = useValue(model.state$.inspectorOpened);
	return (
		<Drawer
			opened={opened}
			onClose={() => model.state$.inspectorOpened.set(false)}
			position="bottom"
			size="min(50dvh, 460px)"
			title="Preview settings"
			closeButtonProps={{ 'aria-label': 'Close preview settings' }}
			overlayProps={{ backgroundOpacity: 0.12, blur: 0 }}
			classNames={{
				content: classes.drawerContent,
				header: classes.drawerHeader,
				body: classes.drawerBody,
			}}
		>
			<PreviewInspector embedded={false} />
		</Drawer>
	);
});

export { PreviewDrawer, PreviewInspector };
