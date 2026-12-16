import {
	Checkbox,
	Code,
	MultiSelect,
	Select,
	Stack,
	Text,
	TextInput,
} from '@mantine/core';
import { useState } from 'react';

import { RangeField } from '@/design-system/controls/RangeField';
import { getOpenTypeFeatureName, getOpenTypeTags } from '@/utils/registry';
import CharacterSelector from './CharacterSelector';
import classes from './FontWorkbench.module.css';
import { type FontOutputSettings, originalStyleCSS } from './model';
import type { Workbench } from './useFontWorkbench';
import { webfontUrl } from './utils';

const fontDisplayOptions = [
	{ value: 'swap', label: 'swap — show fallback first' },
	{ value: 'fallback', label: 'fallback — wait briefly' },
	{ value: 'optional', label: 'optional — only if ready' },
	{ value: 'block', label: 'block — hide text briefly' },
	{ value: 'auto', label: 'auto — browser default' },
];

export function WebfontOptions({
	workbench,
	invalidPath,
}: {
	workbench: Pick<
		Workbench,
		| 'output'
		| 'single'
		| 'readySources'
		| 'isProcessing'
		| 'updateOutput'
		| 'fixedWeight'
		| 'characterError'
		| 'isInspecting'
		| 'weightAxis'
		| 'preview'
	>;
	invalidPath: boolean;
}) {
	const { output, single, readySources, isProcessing: disabled } = workbench;
	const update = (patch: Partial<FontOutputSettings>) =>
		workbench.updateOutput({ ...output, ...patch });
	const [advanced, setAdvanced] = useState(false);
	const available =
		advanced && single ? getOpenTypeTags(single.inspection) : [];
	const styleCSS = originalStyleCSS(single, output);
	const zipContents = [
		workbench.fixedWeight !== undefined
			? `WOFF2 (weight ${workbench.fixedWeight})`
			: readySources.length > 1
				? 'WOFF2 fonts'
				: 'WOFF2',
		...(output.formats.woff ? ['WOFF fallback'] : []),
		...(output.includeCss
			? [styleCSS ? 'CSS with your original style' : 'CSS']
			: []),
		...(readySources.some((source) => source.registry) ? ['license'] : []),
	];
	return (
		<Stack gap="sm">
			<CharacterSelector
				value={output.characters}
				canLinkPreview={!!single}
				error={workbench.characterError}
				disabled={disabled || workbench.isInspecting}
				onChange={(characters) => update({ characters })}
			/>
			<details
				className={classes.advanced}
				onToggle={(e) => setAdvanced(e.currentTarget.open)}
			>
				<summary>
					Advanced settings
					{!advanced && invalidPath ? ' · Check the font path' : ''}
				</summary>
				{advanced && (
					<Stack gap="md" className={classes.advancedContent}>
						{workbench.weightAxis && (
							<>
								<Checkbox
									label="Use one weight"
									description={
										single && single.inspection.axes.length > 1
											? 'Creates a static font at the selected weight. Other axes use their default values.'
											: 'Creates a static font.'
									}
									classNames={{ description: classes.supportingText }}
									checked={workbench.fixedWeight !== undefined}
									disabled={disabled}
									onChange={({ currentTarget: { checked } }) =>
										update({
											fixedWeight: checked
												? (workbench.preview.axes?.wght ??
													single?.registry?.preview?.axes.wght ??
													workbench.weightAxis?.default)
												: undefined,
										})
									}
								/>
								{workbench.fixedWeight !== undefined && (
									<RangeField
										variant="compact"
										label="Export weight"
										min={workbench.weightAxis.min}
										max={workbench.weightAxis.max}
										value={workbench.fixedWeight}
										disabled={disabled}
										onChange={(fixedWeight) => update({ fixedWeight })}
									/>
								)}
							</>
						)}
						{available.length > 0 && (
							<MultiSelect
								label="Keep extra OpenType features"
								description="Keep these features in the font so you can enable them with CSS."
								placeholder="Choose features"
								searchable
								disabled={disabled}
								data={available.map((tag) => ({
									value: tag,
									label: `${getOpenTypeFeatureName(tag)} · ${tag}`,
								}))}
								value={output.features ?? []}
								onChange={(features) => update({ features })}
							/>
						)}
						<Checkbox
							label="Include WOFF fallback"
							description="For older browsers."
							classNames={{ description: classes.supportingText }}
							checked={output.formats.woff}
							disabled={disabled}
							onChange={({ currentTarget: { checked } }) =>
								update({ formats: { ...output.formats, woff: checked } })
							}
						/>
						<Checkbox
							label="Include CSS"
							description="Creates an index.css file with @font-face rules for each family."
							classNames={{ description: classes.supportingText }}
							checked={output.includeCss}
							disabled={disabled}
							onChange={({ currentTarget: { checked } }) =>
								update({
									includeCss: checked,
								})
							}
						/>
						{output.includeCss && (
							<>
								{styleCSS && (
									<details>
										<summary>CSS for the original style</summary>
										<Code block className={classes.pathPreview}>
											{styleCSS}
										</Code>
									</details>
								)}
								<div className={classes.outputSettings}>
									<Select
										label="font-display"
										allowDeselect={false}
										data={fontDisplayOptions}
										value={output.display}
										classNames={{ description: classes.supportingText }}
										disabled={disabled}
										onChange={(value) => update({ display: value ?? 'swap' })}
									/>
									<TextInput
										label="CSS font path"
										error={
											invalidPath
												? 'Use a URL path without spaces, quotes, parentheses or backslashes.'
												: undefined
										}
										description={
											invalidPath ? undefined : (
												<>
													Example:{' '}
													<Code className={classes.pathPreview}>
														{`url('${webfontUrl(output.path, 'font-file.woff2')}')`}
													</Code>
												</>
											)
										}
										inputWrapperOrder={[
											'label',
											'input',
											'description',
											'error',
										]}
										value={output.path}
										classNames={{ description: classes.supportingText }}
										disabled={disabled}
										onChange={({ currentTarget: { value } }) =>
											update({
												path: value,
											})
										}
									/>
								</div>
							</>
						)}
					</Stack>
				)}
			</details>
			<Text size="sm" className={classes.supportingText}>
				ZIP: {zipContents.join(', ')}
			</Text>
		</Stack>
	);
}
