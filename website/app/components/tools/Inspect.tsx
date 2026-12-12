import { Button, CopyButton, TextInput } from '@mantine/core';
import { IconSearch } from '@tabler/icons-react';
import { useMemo, useState } from 'react';

import { formatFileSize } from '@/components/tools/utils';
import type { Workbench } from '@/hooks/useFontWorkbench';
import { getAxisLabel } from '@/utils/font-labels';
import {
	enabledByDefaultFeatureTags,
	getOpenTypeFeatureDescription,
	getOpenTypeFeatureName,
	getOpenTypeTags,
	getPreviewFeatureTags,
} from '@/utils/registry';
import type { LoadedFont } from './fonts';
import { LazyPanel } from './LazyPanel';
import { Axis, Editor, Size, type Specimen, useSpecimen } from './Specimen';
import classes from './Specimen.module.css';

function Features({ spec, features }: { spec: Specimen; features: string[] }) {
	const [search, setSearch] = useState('');
	const filtered = features.filter((tag) =>
		`${tag} ${getOpenTypeFeatureName(tag)}`
			.toLowerCase()
			.includes(search.toLowerCase()),
	);
	return (
		<>
			<TextInput
				leftSection={<IconSearch size={16} />}
				aria-label="Search OpenType features"
				placeholder="Search by name or tag"
				value={search}
				onChange={(e) => setSearch(e.currentTarget.value)}
			/>
			<div className={classes.features}>
				{filtered.map((tag) => (
					<label key={tag}>
						<input
							type="checkbox"
							checked={
								spec.features[tag] ?? enabledByDefaultFeatureTags.has(tag)
							}
							onChange={(e) =>
								spec.setFeatures({
									...spec.features,
									[tag]: e.currentTarget.checked,
								})
							}
						/>
						<span>
							{getOpenTypeFeatureName(tag)}
							<small>{getOpenTypeFeatureDescription(tag)}</small>
						</span>
						<code>{tag}</code>
					</label>
				))}
				{!filtered.length && <p>No matching features in this file.</p>}
			</div>
		</>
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
				<summary>Font tables ({i.tables.length})</summary>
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
	workbench: Workbench;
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
				<button
					type="button"
					className={classes.reset}
					aria-label="Reset preview settings"
					disabled={!spec.canReset}
					onClick={spec.reset}
				>
					Reset
				</button>
			</div>
			<details
				className={classes.details}
				onToggle={(e) => {
					if (e.currentTarget.open) {
						setShowDetails(true);
					}
				}}
			>
				<summary>Font details</summary>
				{showDetails && (
					<>
						<div className={classes.split}>
							<div>
								<Metadata font={font} batch={!workbench.single} />
							</div>
							<div className={classes.settings}>
								{otherAxes.map((axis) => (
									<Axis key={axis.tag} spec={spec} axis={axis} />
								))}
								{features.length > 0 && (
									<details
										onToggle={(event) =>
											setShowFeatures(event.currentTarget.open)
										}
									>
										<summary>Preview OpenType features</summary>
										{showFeatures && (
											<Features spec={spec} features={features} />
										)}
									</details>
								)}
								<details>
									<summary>Preview CSS</summary>
									<pre>{css}</pre>
									<CopyButton value={css}>
										{({ copied, copy }) => (
											<Button variant="default" onClick={copy}>
												{copied ? 'Copied' : 'Copy CSS'}
											</Button>
										)}
									</CopyButton>
								</details>
								<p>These settings change the preview, not the exported font.</p>
							</div>
						</div>
						{font.face && (
							<details
								onToggle={(event) => setGlyphs(event.currentTarget.open)}
							>
								<summary>Glyphs and characters</summary>
								{glyphs && (
									<fieldset disabled={disabled}>
										<LazyPanel
											name="characters"
											load={async () =>
												(
													await import(
														'@/components/font-page/CharacterExplorer'
													)
												).CharacterExplorer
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
					</>
				)}
			</details>
		</div>
	);
}
