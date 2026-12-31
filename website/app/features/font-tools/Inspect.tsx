import { Checkbox, Tabs } from '@mantine/core';
import { useEffect, useMemo, useState } from 'react';

import { CopyAction } from '@/design-system/controls/CopyAction';
import { DisclosureSummary } from '@/design-system/controls/DisclosureSummary';
import { RangeField } from '@/design-system/controls/RangeField';
import { FeaturePicker } from '@/design-system/patterns/FeaturePicker';
import { getAxisLabel } from '@/utils/font-labels';
import { previewFontSize } from '@/utils/preview-defaults';
import {
	getOpenTypeFeatureName,
	getOpenTypeTags,
	getPreviewFeatureTags,
} from '@/utils/registry';
import type { LoadedFont } from './fonts';
import { LazyPanel } from './LazyPanel';
import { Axis, Editor, type Specimen, useSpecimen } from './Specimen';
import classes from './Specimen.module.css';
import type { Workbench } from './useFontWorkbench';
import { formatFileSize } from './utils';

function Features({
	spec,
	features,
	workbench,
	disabled,
}: {
	spec: Specimen;
	features: string[];
	workbench: Pick<
		Workbench,
		'output' | 'updateOutput' | 'single' | 'preset' | 'hasResults'
	>;
	disabled: boolean;
}) {
	const { output, updateOutput } = workbench;
	const keep =
		workbench.single &&
		workbench.preset === 'optimizer' &&
		!workbench.hasResults;
	const extras = output.features ?? [];
	const [search, setSearch] = useState('');
	return (
		<div className={classes.features}>
			<FeaturePicker
				action={
					keep
						? (tag) => (
								<Checkbox
									aria-label={`Keep ${getOpenTypeFeatureName(tag)} in webfont`}
									disabled={disabled}
									checked={extras.includes(tag)}
									onChange={(e) =>
										updateOutput({
											...output,
											features: e.currentTarget.checked
												? [...extras, tag]
												: extras.filter((t) => t !== tag),
										})
									}
								/>
							)
						: undefined
				}
				tags={features}
				values={spec.features}
				onChange={spec.setFeatures}
				search={search}
				onSearch={setSearch}
			/>
		</div>
	);
}

function Metadata({ font, batch }: { font: LoadedFont; batch: boolean }) {
	const { inspection: i } = font;
	const rows = [
		...(batch
			? [['File', `${font.file.name} · ${formatFileSize(font.file.size)}`]]
			: []),
		...(batch || (font.registry && font.registry.family !== i.familyName)
			? [['Family', i.familyName]]
			: []),
		['Style', i.subfamilyName || i.style],
		['Version', i.fontVersion ?? 'Not declared'],
		['Glyphs', i.glyphs.toLocaleString('en')],
		['OpenType features', getOpenTypeTags(i).length],
		...i.axes.map((a) => [
			getAxisLabel(a.tag),
			`${a.min}–${a.max} · Default ${a.default}`,
		]),
	];
	return (
		<>
			<dl className={classes.facts}>
				{rows.map(([k, v]) => (
					<div key={k}>
						<dt>{k}</dt>
						<dd>{v}</dd>
					</div>
				))}
			</dl>
			<details>
				<DisclosureSummary>Font tables ({i.tables.length})</DisclosureSummary>
				<code>{i.tables.join(' · ')}</code>
			</details>
		</>
	);
}

export function Inspect({
	font,
	onSubset,
	workbench,
	disabled,
}: {
	font: LoadedFont;
	onSubset: (text: string) => void;
	disabled: boolean;
	workbench: Pick<
		Workbench,
		| 'preview'
		| 'previewText'
		| 'setPreview'
		| 'editPreview'
		| 'output'
		| 'hasResults'
		| 'characterError'
		| 'single'
		| 'preset'
		| 'updateOutput'
	>;
}) {
	const spec = useSpecimen(font, workbench);
	const [view, setView] = useState('preview');
	const [visitedGlyphs, setVisitedGlyphs] = useState(false);
	const linked = !!workbench.output.characters.linked && !workbench.hasResults;
	useEffect(() => {
		if (workbench.characterError && linked) {
			setView('preview');
		}
	}, [workbench.characterError, linked]);
	const otherAxes = font.inspection.axes.filter((axis) => axis.tag !== 'wght');
	const features = useMemo(
		() => getPreviewFeatureTags(font.inspection),
		[font.inspection],
	);
	const css = [
		`font-size: ${spec.size}px;`,
		`font-variation-settings: ${spec.style.fontVariationSettings};`,
		`font-feature-settings: ${spec.style.fontFeatureSettings};`,
	].join('\n');
	return (
		<div>
			{!font.face && (
				<p role="status" className={classes.warn}>
					This browser can’t preview the file. You can still inspect and export
					it.
				</p>
			)}

			<Tabs
				value={view}
				onChange={(next) => {
					if (next) {
						setView(next);
						if (next === 'glyphs') {
							setVisitedGlyphs(true);
						}
					}
				}}
				classNames={{ tab: classes.tab }}
			>
				<Tabs.List aria-label="Inspect font" className={classes.tabs}>
					<Tabs.Tab value="preview">Preview</Tabs.Tab>
					{font.face && <Tabs.Tab value="glyphs">Glyphs</Tabs.Tab>}
					{features.length > 0 && <Tabs.Tab value="type">Typography</Tabs.Tab>}
					<Tabs.Tab value="details">Details</Tabs.Tab>
				</Tabs.List>
				<Tabs.Panel value={view === 'type' ? 'type' : 'preview'}>
					<Editor
						spec={spec}
						disabled={disabled}
						linked={linked}
						error={view === 'preview' ? workbench.characterError : undefined}
					/>
					<div className={classes.controls}>
						<RangeField
							{...previewFontSize}
							variant="compact"
							value={spec.size}
							onChange={spec.setSize}
						/>
						{spec.weight && <Axis spec={spec} axis={spec.weight} />}
					</div>
					{view === 'type' && (
						<Features
							spec={spec}
							features={features}
							workbench={workbench}
							disabled={disabled}
						/>
					)}
				</Tabs.Panel>
				<Tabs.Panel value="details">
					<div className={classes.split}>
						<div>
							<Metadata font={font} batch={!workbench.single} />
						</div>
						<div className={classes.settings}>
							{otherAxes.map((axis) => (
								<Axis key={axis.tag} spec={spec} axis={axis} />
							))}
							<div className={classes.cssTitle}>
								<strong>Preview CSS</strong>
								<CopyAction value={css} label="Copy CSS" />
							</div>
							<pre>{css}</pre>
						</div>
					</div>
				</Tabs.Panel>
				<Tabs.Panel value="glyphs" className={classes.details}>
					{font.face && visitedGlyphs && (
						<fieldset disabled={disabled}>
							<LazyPanel
								name="characters"
								load={async () =>
									(await import('@/components/font-page/CharacterExplorer'))
										.CharacterExplorer
								}
								panelProps={{
									metadata: {
										family: font.inspection.familyName,
										id: String(font.id),
									},
									localFace: font.face,
									capabilities: font.inspection,
									onSubset,
								}}
							/>
						</fieldset>
					)}
				</Tabs.Panel>
			</Tabs>
		</div>
	);
}
