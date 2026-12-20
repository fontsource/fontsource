import {
	Checkbox,
	Code,
	MultiSelect,
	Select,
	Stack,
	TextInput,
} from '@mantine/core';
import { IconChevronRight } from '@tabler/icons-react';
import { useState } from 'react';

import {
	DependentFields,
	OptionGroup,
} from '@/design-system/controls/OptionGroup';
import { RangeField } from '@/design-system/controls/RangeField';
import { fontDisplayOptions } from '@/utils/font-display';
import { getOpenTypeFeatureName, getOpenTypeTags } from '@/utils/registry';
import CharacterSelector from './CharacterSelector';
import classes from './FontWorkbench.module.css';
import { type FontOutputSettings, originalStyleCSS } from './model';
import type { Workbench } from './useFontWorkbench';
import { webfontUrl } from './utils';

export function WebfontOptions({
	workbench,
	invalidPath,
}: {
	workbench: Pick<
		Workbench,
		| 'output'
		| 'single'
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
	const { output, single, isProcessing: disabled } = workbench;
	const update = (patch: Partial<FontOutputSettings>) =>
		workbench.updateOutput({ ...output, ...patch });

	const [showCss, setShowCss] = useState(false);
	const available = single ? getOpenTypeTags(single.inspection) : [];
	const styleCSS = originalStyleCSS(single, output);
	const previewWeight =
		workbench.preview.axes?.wght ??
		single?.registry?.preview?.axes.wght ??
		workbench.weightAxis?.default;
	return (
		<div className={classes.options}>
			<CharacterSelector
				value={output.characters}
				canLinkPreview={!!single}
				error={workbench.characterError}
				disabled={disabled || workbench.isInspecting}
				onChange={(characters) => update({ characters })}
			/>
			{available.length > 0 && (
				<MultiSelect
					label="OpenType features"
					placeholder={output.features?.length ? undefined : 'Font defaults'}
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
			<OptionGroup title="Webfont options">
				{workbench.weightAxis && (
					<Stack gap={4}>
						<Checkbox
							label="Use one weight"
							description={
								workbench.fixedWeight !== undefined &&
								single &&
								single.inspection.axes.length > 1
									? 'Other axes use their default values.'
									: undefined
							}
							classNames={{ description: classes.supportingText }}
							checked={workbench.fixedWeight !== undefined}
							disabled={disabled}
							onChange={({ currentTarget: { checked } }) =>
								update({
									fixedWeight: checked ? previewWeight : undefined,
								})
							}
						/>
						{workbench.fixedWeight !== undefined && (
							<DependentFields>
								<RangeField
									variant="inline"
									label="Export weight"
									min={workbench.weightAxis.min}
									max={workbench.weightAxis.max}
									value={workbench.fixedWeight}
									disabled={disabled}
									onChange={(fixedWeight) => update({ fixedWeight })}
								/>
								{previewWeight !== workbench.fixedWeight && (
									<button
										type="button"
										className={classes.link}
										disabled={disabled}
										onClick={() => update({ fixedWeight: previewWeight })}
									>
										Use preview weight ({previewWeight})
									</button>
								)}
							</DependentFields>
						)}
					</Stack>
				)}
				<Checkbox
					label="Include WOFF fallback"
					checked={output.formats.woff}
					disabled={disabled}
					onChange={({ currentTarget: { checked } }) =>
						update({ formats: { ...output.formats, woff: checked } })
					}
				/>

				<div className={classes.cssRow}>
					<Checkbox
						label="Include CSS"
						checked={output.includeCss}
						disabled={disabled}
						onChange={({ currentTarget: { checked } }) =>
							update({
								includeCss: checked,
							})
						}
					/>
					{output.includeCss && (
						<button
							type="button"
							className={classes.link}
							aria-expanded={showCss}
							onClick={() => setShowCss(!showCss)}
						>
							{showCss ? 'Done' : invalidPath ? 'Check font path' : 'Edit CSS'}
							<IconChevronRight size={16} aria-hidden />
						</button>
					)}
				</div>
				{output.includeCss && showCss && (
					<Stack mt="sm" gap="sm">
						<Select
							label="font-display"
							allowDeselect={false}
							data={[...fontDisplayOptions]}
							value={output.display}
							classNames={{ description: classes.supportingText }}
							disabled={disabled}
							onChange={(value) => update({ display: value ?? 'swap' })}
						/>
						<TextInput
							label="Font path"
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
							inputWrapperOrder={['label', 'input', 'description', 'error']}
							value={output.path}
							classNames={{ description: classes.supportingText }}
							disabled={disabled}
							onChange={({ currentTarget: { value } }) =>
								update({
									path: value,
								})
							}
						/>
						{styleCSS && (
							<Code block className={classes.pathPreview}>
								{styleCSS}
							</Code>
						)}
					</Stack>
				)}
			</OptionGroup>
		</div>
	);
}
