import { OptionGroup } from '@/design-system/controls/OptionGroup';
import { SegmentedField } from '@/design-system/controls/SegmentedField';
import '@mantine/core/styles/Pill.css';
import '@mantine/core/styles/PillsInput.css';

import { Checkbox, MultiSelect, Text, Textarea } from '@mantine/core';
import { useEffect, useRef } from 'react';

import { characterSetOptions } from './characters';
import classes from './FontWorkbench.module.css';
import type { CharacterSelection } from './model';
import { textCodepoints } from './utils';

interface CharacterSelectorProps {
	value: CharacterSelection;
	canLinkPreview: boolean;
	onChange: (value: CharacterSelection) => void;
	disabled?: boolean;
	error?: string;
}

const CharacterSelector = ({
	value,
	canLinkPreview,
	onChange,
	disabled = false,
	error,
}: CharacterSelectorProps) => {
	const inputRef = useRef<HTMLInputElement>(null);
	const textRef = useRef<HTMLTextAreaElement>(null);
	const usingPreview = canLinkPreview && value.linked === true;
	const count = value.mode === 'text' ? textCodepoints(value.text).size : 0;
	const countLabel = `${count} character${count === 1 ? '' : 's'}`;
	useEffect(() => {
		if (error && !usingPreview) {
			(textRef.current ?? inputRef.current)?.focus();
		}
	}, [error, usingPreview]);
	return (
		<div>
			<OptionGroup title="Characters to keep">
				<SegmentedField<CharacterSelection['mode']>
					fullWidth
					density="compact"
					aria-label="Characters to keep"
					disabled={disabled}
					data={[
						{ label: 'All', value: 'all' },
						{ label: 'Languages', value: 'subsets' },
						{ label: 'Text', value: 'text' },
					]}
					value={value.mode}
					onChange={(mode) =>
						onChange({
							...value,
							mode,
							// Preserve a deliberate opt-out when switching character modes.
							linked:
								value.linked === false
									? false
									: (mode === 'text' && canLinkPreview) || undefined,
						})
					}
				/>
			</OptionGroup>

			{value.mode === 'subsets' && (
				<MultiSelect
					ref={inputRef}
					openOnFocus={!error}
					error={error}
					placeholder="Search character sets"
					mt="md"
					maw={700}
					label="Character sets"
					classNames={{ description: classes.supportingText }}
					description="Include Latin for basic letters, numbers, and punctuation."
					data={characterSetOptions}
					searchable
					clearable
					value={value.subsets}
					disabled={disabled}
					onChange={(subsets) => onChange({ ...value, subsets })}
				/>
			)}
			{value.mode === 'text' && canLinkPreview && (
				<div className={classes.previewChoice}>
					<Checkbox
						label="Use preview text only"
						disabled={disabled}
						checked={usingPreview}
						onChange={(e) =>
							onChange(
								e.currentTarget.checked
									? { ...value, linked: true, customText: value.text }
									: {
											...value,
											linked: false,
											text: value.customText ?? value.text,
										},
							)
						}
					/>
					{usingPreview && (
						<Text
							id="preview-selection-hint"
							size="sm"
							className={error ? classes.errorText : classes.supportingText}
							role={error ? 'alert' : 'status'}
						>
							{error ?? countLabel}
						</Text>
					)}
				</div>
			)}
			{value.mode === 'text' && !usingPreview && (
				<Textarea
					ref={textRef}
					error={error}
					mt="md"
					maw={700}
					label="Text to keep"
					classNames={{ description: classes.supportingText }}
					description={`${countLabel} · Other characters may use a fallback font.`}
					minRows={3}
					maxRows={6}
					autosize
					value={value.text}
					disabled={disabled}
					onChange={(event) =>
						onChange({ ...value, text: event.currentTarget.value })
					}
				/>
			)}
		</div>
	);
};

export default CharacterSelector;
