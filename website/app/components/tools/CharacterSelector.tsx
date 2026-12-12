import '@mantine/core/styles/Radio.css';
import '@mantine/core/styles/Pill.css';
import '@mantine/core/styles/PillsInput.css';

import { MultiSelect, Radio, Text, Textarea } from '@mantine/core';
import { useEffect, useRef } from 'react';

import { characterSetOptions } from './characters';
import classes from './FontWorkbench.module.css';
import type { CharacterSelection } from './model';
import { ToolOptions } from './ToolOptions';

interface CharacterSelectorProps {
	value: CharacterSelection;
	previewText?: string;
	onChange: (value: CharacterSelection) => void;
	disabled?: boolean;
	error?: string;
}

const CharacterSelector = ({
	value,
	previewText,
	onChange,
	disabled = false,
	error,
}: CharacterSelectorProps) => {
	const inputRef = useRef<HTMLInputElement>(null);
	const textRef = useRef<HTMLTextAreaElement>(null);
	const usingPreview =
		previewText !== undefined &&
		(value.mode !== 'text' || value.linked === true);
	useEffect(() => {
		if (error) {
			(usingPreview && value.mode === 'text'
				? document.getElementById('tool-preview-text')
				: (textRef.current ?? inputRef.current)
			)?.focus();
		}
	}, [error, usingPreview, value.mode]);
	return (
		<ToolOptions title="Characters to keep">
			<Radio.Group
				aria-label="Characters to keep"
				value={value.mode}
				onChange={(mode) =>
					onChange({
						...value,
						mode: mode as CharacterSelection['mode'],
						linked: mode === 'text' && previewText !== undefined,
						text:
							mode === 'text' && previewText !== undefined
								? previewText
								: value.text,
					})
				}
			>
				<div className={classes.choices}>
					<Radio value="all" label="All characters" disabled={disabled} />
					<Radio
						value="subsets"
						label="Choose character sets"
						disabled={disabled}
					/>
					<Radio
						value="text"
						label={usingPreview ? 'Preview text only' : 'Enter text'}
						disabled={disabled}
					/>
				</div>
			</Radio.Group>

			{value.mode === 'subsets' && (
				<MultiSelect
					ref={inputRef}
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
			{value.mode === 'text' && usingPreview && (
				<Text
					mt="sm"
					size="sm"
					className={classes.supportingText}
					c={error ? 'red' : undefined}
					role={error ? 'alert' : 'status'}
					id="preview-selection-hint"
				>
					{error ?? 'Only use this for text that won’t change.'}
				</Text>
			)}
			{value.mode === 'text' && !usingPreview && (
				<Textarea
					ref={textRef}
					error={error}
					mt="md"
					maw={700}
					label="Text to keep"
					classNames={{ description: classes.supportingText }}
					description="Other characters will use a fallback font."
					minRows={3}
					autosize
					value={value.text}
					disabled={disabled}
					onChange={(event) =>
						onChange({ ...value, text: event.currentTarget.value })
					}
				/>
			)}
		</ToolOptions>
	);
};

export default CharacterSelector;
