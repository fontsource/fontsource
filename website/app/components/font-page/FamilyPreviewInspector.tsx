import { observer, useValue } from '@legendapp/state/react';
import { Drawer } from '@mantine/core';
import { IconItalic, IconRestore } from '@tabler/icons-react';

import { RangeField } from '@/design-system/controls/RangeField';
import { SearchField } from '@/design-system/controls/SearchField';
import { SegmentedField } from '@/design-system/controls/SegmentedField';
import { FeatureList } from '@/design-system/patterns/FeatureList';
import {
	getOpenTypeFeatureDescription,
	getOpenTypeFeatureName,
} from '@/utils/registry';
import { normalizeSearchValue } from '@/utils/search';
import classes from './FamilyPreview.module.css';
import { usePreviewEditor } from './FamilyPreviewContext';
import {
	enabledByDefaultFeatureTags,
	getActiveAxes,
	getActiveFeatureTags,
	getActiveSource,
	getAdjustableAxes,
	getAvailableWeights,
	type PreviewInspectorSection,
	resetAxes,
	resetCurrentTypography,
	resetFeatures,
	typographyMatches,
	updateCurrentTypography,
} from './FamilyPreviewState';

const exclusiveFeatureGroups = [
	['lnum', 'onum'],
	['pnum', 'tnum'],
	['subs', 'sups'],
] as const;

export const PreviewTypographyControls = observer(
	({ idPrefix }: { idPrefix: string }) => {
		const model = usePreviewEditor();
		const mode = useValue(model.state$.mode);
		const typography = useValue(model.state$.typographyByMode[mode]);
		const activeAxes = useValue(() => getActiveAxes(model));
		const weightAxis = activeAxes.find((axis) => axis.tag === 'wght');
		const availableWeights = getAvailableWeights(model.metadata.weights);
		const weightMin = weightAxis?.min ?? Math.min(...availableWeights);
		const weightMax = weightAxis?.max ?? Math.max(...availableWeights);
		const changed = !typographyMatches(
			typography,
			model.initialTypography[mode],
		);

		return (
			<section className={classes.inspectorSection} aria-label="Typography">
				<RangeField
					id={`${idPrefix}-size`}
					label="Font size"
					value={typography.size}
					min={8}
					max={300}
					step={1}
					unit="px"
					onChange={(size) => updateCurrentTypography(model, { size })}
				/>
				{mode !== 'compare' && (
					<RangeField
						id={`${idPrefix}-weight`}
						label="Weight"
						description={
							weightMin === weightMax
								? 'This family provides one fixed weight.'
								: undefined
						}
						value={typography.weight}
						min={weightMin}
						max={weightMax}
						step={weightAxis?.step ?? 1}
						marks={
							weightAxis
								? undefined
								: availableWeights.map((value) => ({ value }))
						}
						restrictToMarks={!weightAxis && availableWeights.length > 1}
						fixed={weightMin === weightMax}
						onChange={(weight) => updateCurrentTypography(model, { weight })}
					/>
				)}
				{model.metadata.styles.includes('italic') && (
					<div className={classes.segmentedField}>
						<div className={classes.rangeCopy}>
							<div className={classes.rangeLabel}>
								<span>Style</span>
							</div>
							<p
								id={`${idPrefix}-style-description`}
								className={classes.controlDescription}
							>
								Switches between upright and italic forms.
							</p>
						</div>
						<SegmentedField
							density="compact"
							fullWidth
							aria-label="Font style"
							aria-describedby={`${idPrefix}-style-description`}
							value={typography.italic ? 'italic' : 'normal'}
							data={[
								{ label: 'Normal', value: 'normal' },
								{
									label: (
										<span className={classes.italicLabel}>
											<IconItalic aria-hidden height={16} />
											Italic
										</span>
									),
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
						<RangeField
							id={`${idPrefix}-tracking`}
							label="Letter spacing"
							description="Changes the space between characters."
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
							id={`${idPrefix}-line-height`}
							label="Line height"
							description="Changes the vertical space between lines."
							value={Number(
								(typography.size * typography.lineHeight).toFixed(1),
							)}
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
	},
);

const PreviewAxisControls = observer(({ idPrefix }: { idPrefix: string }) => {
	const model = usePreviewEditor();
	const adjustableAxes = useValue(() => getAdjustableAxes(model));
	const axisValues = useValue(model.state$.axisValues);
	const axisQuery = useValue(model.state$.axisQuery);
	if (!adjustableAxes.length) {
		return null;
	}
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
					<RangeField
						key={axis.tag}
						id={`${idPrefix}-axis-${axis.tag}`}
						label={axis.name}
						tag={axis.tag}
						description={axis.description}
						value={axisValues[axis.tag] ?? axis.default}
						min={axis.min}
						max={axis.max}
						step={axis.step}
						onChange={(value) =>
							model.state$.axisValues.set({
								...model.state$.axisValues.peek(),
								[axis.tag]: value,
							})
						}
					/>
				))}
				{filteredAxes.length === 0 && (
					<p className={classes.emptyState} role="status">
						No variable axes match “{axisQuery}”.
					</p>
				)}
			</div>
		</section>
	);
});

const PreviewFeatureControls = observer(() => {
	const model = usePreviewEditor();
	const featureTags = useValue(() => getActiveFeatureTags(model));
	const featureValues = useValue(model.state$.featureValues);
	const featureQuery = useValue(model.state$.featureQuery);
	const query = normalizeSearchValue(featureQuery);
	const filteredFeatures = query
		? featureTags.filter((tag) =>
				normalizeSearchValue(
					`${getOpenTypeFeatureName(tag)} ${tag} ${getOpenTypeFeatureDescription(tag)}`,
				).includes(query),
			)
		: featureTags;
	const changed = featureTags.some(
		(tag) =>
			Boolean(featureValues[tag]) !== enabledByDefaultFeatureTags.has(tag),
	);
	const toggleFeature = (tag: string) => {
		const values = model.state$.featureValues.peek();
		const enabled = !values[tag];
		const next = { ...values, [tag]: enabled };
		if (enabled) {
			for (const group of exclusiveFeatureGroups) {
				if (!(group as readonly string[]).includes(tag)) {
					continue;
				}
				for (const peer of group) {
					if (peer !== tag) {
						next[peer] = false;
					}
				}
			}
		}
		model.state$.featureValues.set(next);
	};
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
			{featureTags.length === 0 ? (
				<PreviewCapabilitiesStatus />
			) : (
				<>
					{featureTags.length > 8 && (
						<SearchField
							compact
							label="Search OpenType features"
							placeholder={`Search ${featureTags.length} features`}
							value={featureQuery}
							onChange={model.state$.featureQuery.set}
						/>
					)}
					{filteredFeatures.length > 0 && (
						<FeatureList
							tags={filteredFeatures}
							isEnabled={(tag) => Boolean(featureValues[tag])}
							onChange={toggleFeature}
						/>
					)}
				</>
			)}
			{query && filteredFeatures.length === 0 && (
				<p className={classes.emptyState} role="status">
					No OpenType features match “{featureQuery}”.
				</p>
			)}
		</section>
	);
});

const PreviewCapabilitiesStatus = observer(() => {
	const model = usePreviewEditor();
	const activeSource = useValue(() => getActiveSource(model));
	const capabilitiesBySource = useValue(model.state$.capabilitiesBySource);
	if (!activeSource) {
		return null;
	}
	const cached = capabilitiesBySource[activeSource.sha256] !== undefined;
	if (!cached) {
		return (
			<p className={classes.capabilitiesStatus} role="status">
				Loading OpenType features for this style…
			</p>
		);
	}
	if (capabilitiesBySource[activeSource.sha256] !== null) {
		return null;
	}

	return (
		<div className={classes.capabilitiesStatus} role="status">
			<span>OpenType features couldn’t load.</span>
			<button
				type="button"
				onClick={() => {
					const next = { ...model.state$.capabilitiesBySource.peek() };
					delete next[activeSource.sha256];
					model.state$.capabilitiesBySource.set(next);
				}}
			>
				Try again
			</button>
		</div>
	);
});

const PreviewInspector = observer(
	({ idPrefix, embedded }: { idPrefix: string; embedded: boolean }) => {
		const model = usePreviewEditor();
		const inspectorSection = useValue(model.state$.inspectorSection);
		const adjustableAxes = useValue(() => getAdjustableAxes(model));
		const featureTags = useValue(() => getActiveFeatureTags(model));
		const activeSource = useValue(() => getActiveSource(model));
		const capabilitiesBySource = useValue(model.state$.capabilitiesBySource);
		const activeCapabilitiesCached = activeSource
			? capabilitiesBySource[activeSource.sha256] !== undefined
			: true;
		const activeCapabilities = activeSource
			? capabilitiesBySource[activeSource.sha256]
			: model.capabilities;
		const featureCapabilitiesUnresolved = Boolean(
			activeSource &&
				(!activeCapabilitiesCached || activeCapabilities === null),
		);
		const showFeatureSection =
			model.familyKind !== 'symbols' &&
			(featureTags.length > 0 || featureCapabilitiesUnresolved);
		const sections: Array<{
			label: string;
			value: PreviewInspectorSection;
		}> = [
			{ label: 'Typography', value: 'typography' },
			...(adjustableAxes.length
				? [{ label: 'Variable', value: 'axes' as const }]
				: []),
			...(showFeatureSection
				? [{ label: 'Features', value: 'features' as const }]
				: []),
		];
		const activeSection = sections.some(
			(section) => section.value === inspectorSection,
		)
			? inspectorSection
			: 'typography';

		return (
			<div className={classes.inspectorContent}>
				{embedded && (
					<div className={classes.inspectorHeading}>
						<h2>Preview settings</h2>
					</div>
				)}
				{sections.length > 1 && (
					<div className={classes.inspectorSectionChooser}>
						<SegmentedField
							density="compact"
							fullWidth
							aria-label="Settings section"
							value={activeSection}
							data={sections}
							onChange={(value) =>
								model.state$.inspectorSection.set(
									value as PreviewInspectorSection,
								)
							}
						/>
					</div>
				)}
				<div key={activeSection} className={classes.inspectorScroll}>
					{activeSection === 'typography' && (
						<PreviewTypographyControls idPrefix={idPrefix} />
					)}
					{activeSection === 'axes' && (
						<PreviewAxisControls idPrefix={idPrefix} />
					)}
					{activeSection === 'features' && <PreviewFeatureControls />}
				</div>
			</div>
		);
	},
);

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
			<PreviewInspector idPrefix="mobile-preview" embedded={false} />
		</Drawer>
	);
});

export { PreviewDrawer, PreviewInspector };
