import { useMemo, useState } from 'react';

import { CopyAction } from '@/design-system/controls/CopyAction';
import { DisclosureSummary } from '@/design-system/controls/DisclosureSummary';
import { FeaturePicker } from '@/design-system/patterns/FeaturePicker';
import { getAxisLabel } from '@/utils/font-labels';
import { getOpenTypeTags, getPreviewFeatureTags } from '@/utils/registry';
import type { LoadedFont } from './fonts';
import { LazyPanel } from './LazyPanel';
import { Axis, Editor, Size, type Specimen, useSpecimen } from './Specimen';
import classes from './Specimen.module.css';
import type { Workbench } from './useFontWorkbench';
import { formatFileSize } from './utils';

function Features({ spec, features }: { spec: Specimen; features: string[] }) {
	const [search, setSearch] = useState('');
	return (
		<div className={classes.features}>
			<FeaturePicker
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
	>;
}) {
	const spec = useSpecimen(font, workbench);
	const [showDetails, setShowDetails] = useState(false);
	const [glyphs, setGlyphs] = useState(false);
	const [showFeatures, setShowFeatures] = useState(false);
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
			<Editor
				spec={spec}
				disabled={disabled}
				linked={Boolean(
					workbench.output.characters.linked && !workbench.hasResults,
				)}
				error={workbench.characterError}
			/>
			<div className={classes.controls}>
				<Size spec={spec} />
				{spec.weight && <Axis spec={spec} axis={spec.weight} />}
			</div>
			<div className={classes.details}>
				<details
					onToggle={(e) => {
						if (e.currentTarget.open) {
							setShowDetails(true);
						}
					}}
				>
					<DisclosureSummary>Font details</DisclosureSummary>
					{showDetails && (
						<div className={classes.split}>
							<div>
								<Metadata font={font} batch={!workbench.single} />
							</div>
							<div className={classes.settings}>
								{otherAxes.map((axis) => (
									<Axis key={axis.tag} spec={spec} axis={axis} />
								))}
								<details>
									<DisclosureSummary>Preview CSS</DisclosureSummary>
									<pre>{css}</pre>
									<CopyAction value={css} label="Copy CSS" />
								</details>
								<p>These settings change the preview, not the exported font.</p>
							</div>
						</div>
					)}
				</details>
				{features.length > 0 && (
					<details
						onToggle={(event) => setShowFeatures(event.currentTarget.open)}
					>
						<DisclosureSummary>Preview OpenType features</DisclosureSummary>
						{showFeatures && <Features spec={spec} features={features} />}
					</details>
				)}
				{font.face && (
					<details onToggle={(event) => setGlyphs(event.currentTarget.open)}>
						<DisclosureSummary>Glyphs and characters</DisclosureSummary>
						{glyphs && (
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
					</details>
				)}
			</div>
		</div>
	);
}
