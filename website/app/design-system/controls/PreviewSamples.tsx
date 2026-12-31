import { Menu, UnstyledButton } from '@mantine/core';
import { IconCheck } from '@tabler/icons-react';
import { Fragment } from 'react';

import { IconCaret } from '@/components/icons';
import { latinSentence } from '@/utils/preview-defaults';
import classes from './PreviewSamples.module.css';

const previewSamples: {
	heading: string;
	values: { text: string; label?: string }[];
}[] = [
	{
		heading: 'Sentences',
		values: [
			{ text: latinSentence },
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

export function PreviewSamples({
	value,
	onChange,
	disabled,
}: {
	// Undefined selects Default. A blank or unlisted custom value selects nothing.
	value?: string | null;
	onChange: (text: string | undefined) => void;
	disabled?: boolean;
}) {
	return (
		<Menu
			shadow="xs"
			position="bottom-end"
			checkIcon={<IconCheck size={12} stroke={2.5} aria-hidden="true" />}
			middlewares={{ shift: { crossAxis: true, padding: 12 } }}
		>
			<Menu.Target>
				<UnstyledButton
					type="button"
					disabled={disabled}
					className={classes.trigger}
				>
					Samples
					<IconCaret height={5} aria-hidden="true" />
				</UnstyledButton>
			</Menu.Target>
			<Menu.Dropdown className={classes.samples}>
				<Menu.RadioGroup
					value={value === undefined ? '' : value || null}
					onChange={(sample) => onChange(sample || undefined)}
				>
					<Menu.RadioItem closeMenuOnClick value="">
						Default
					</Menu.RadioItem>
					{previewSamples.map(({ heading, values }) => (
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
	);
}
