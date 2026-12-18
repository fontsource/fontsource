import { useValue } from '@legendapp/state/react';
import { Menu, TextInput, UnstyledButton } from '@mantine/core';
import { IconCheck } from '@tabler/icons-react';
import { Fragment } from 'react';

import { IconCaret } from '@/components/icons';
import { previewText } from '@/utils/preview-text';
import type { SearchState } from './observables';
import classes from './PreviewTextInput.module.css';

const samples: {
	heading: string;
	values: { text: string; label?: string }[];
}[] = [
	{
		heading: 'Sentences',
		values: [
			{ text: previewText.language.fallback },
			{ text: 'The quick brown fox jumps over the lazy dog.' },
		],
	},
	{
		heading: 'Alphabets',
		values: [
			{ text: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', label: 'Uppercase alphabet' },
			{ text: 'abcdefghijklmnopqrstuvwxyz', label: 'Lowercase alphabet' },
		],
	},
	{ heading: 'Numbers', values: [{ text: '0123456789', label: 'Numbers' }] },
	{
		heading: 'Symbols',
		values: [{ text: "!@#$%^&*()_+-=[]{}|;':,./<>?", label: 'Symbols' }],
	},
];

export function PreviewTextInput({ state$ }: { state$: SearchState }) {
	const value = useValue(state$.preview.customValue);

	return (
		<div className={classes.wrapper}>
			<TextInput
				aria-label="Preview text"
				placeholder="Preview text"
				dir="auto"
				value={value}
				onChange={(event) =>
					state$.preview.customValue.set(event.currentTarget.value)
				}
				autoComplete="off"
				variant="unstyled"
				classNames={{
					root: classes.field,
					wrapper: classes.field,
					input: classes.input,
				}}
			/>
			<Menu
				shadow="xs"
				position="bottom-end"
				checkIcon={<IconCheck size={12} stroke={2.5} aria-hidden="true" />}
				middlewares={{ shift: { crossAxis: true, padding: 12 } }}
			>
				<Menu.Target>
					<UnstyledButton type="button" className={classes.trigger}>
						Samples
						<IconCaret height={5} aria-hidden="true" />
					</UnstyledButton>
				</Menu.Target>
				<Menu.Dropdown className={classes.samples}>
					<Menu.RadioGroup
						value={value}
						onChange={(sample) => state$.preview.customValue.set(sample)}
					>
						<Menu.RadioItem closeMenuOnClick value="">
							Default
						</Menu.RadioItem>
						{samples.map(({ heading, values }) => (
							<Fragment key={heading}>
								<Menu.Label>{heading}</Menu.Label>
								{values.map(({ text, label }) => (
									<Menu.RadioItem
										key={text}
										value={text}
										closeMenuOnClick
										aria-label={label && `${label}: ${text}`}
									>
										{text}
									</Menu.RadioItem>
								))}
							</Fragment>
						))}
					</Menu.RadioGroup>
				</Menu.Dropdown>
			</Menu>
		</div>
	);
}
