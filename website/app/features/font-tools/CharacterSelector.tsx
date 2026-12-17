import { OptionGroup } from '@/design-system/controls/OptionGroup';
import '@mantine/core/styles/Radio.css';
import '@mantine/core/styles/Pill.css';
import '@mantine/core/styles/PillsInput.css';

import { MultiSelect, Radio, Text, Textarea } from '@mantine/core';
import { useEffect, useRef } from 'react';

import { characterSetOptions } from './characters';
import classes from './FontWorkbench.module.css';
import type { CharacterSelection } from './model';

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
	const usingPreview =
		canLinkPreview && (value.mode !== 'text' || value.linked === true);
	useEffect(() => {
		if (error) {
			(usingPreview && value.mode === 'text'
				? document.getElementById('tool-preview-text')
				: (textRef.current ?? inputRef.current)
			)?.focus();
		}
	}, [error, usingPreview, value.mode]);
	return (
		<div>
			<OptionGroup title="Characters to keep">
				<p className={classes.supportingText}>
					Subsetting can reduce file size by removing characters you don’t need.
				</p>
				<Radio.Group
					label="Characters to keep"
					styles={{ label: { display: 'none' } }}
					value={value.mode}
					onChange={(mode) =>
						onChange({
							...value,
							mode: mode as CharacterSelection['mode'],
							linked: mode === 'text' && canLinkPreview,
						})
					}
				>
					<Radio value="all" label="All characters" disabled={disabled} />
					<Radio value="subsets" label="Character sets" disabled={disabled} />
					<Radio
						value="text"
						label={usingPreview ? 'Preview text only' : 'Enter text'}
						disabled={disabled}
					/>
				</Radio.Group>
			</OptionGroup>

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
					className={error ? classes.errorText : classes.supportingText}
					role={error ? 'alert' : 'status'}
					id="preview-selection-hint"
				>
					{error ?? 'Best for fixed text, such as a logo or headline.'}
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
					description="Other characters may appear in a fallback font."
					minRows={3}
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
