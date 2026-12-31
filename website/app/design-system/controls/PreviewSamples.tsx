import { Menu, UnstyledButton } from '@mantine/core';
import { IconCheck } from '@tabler/icons-react';

import { IconCaret } from '@/components/icons';
import { latinSentence } from '@/utils/preview-defaults';
import classes from './PreviewSamples.module.css';

function sample(text: string, label?: string) {
	return (
		<Menu.RadioItem
			value={text}
			closeMenuOnClick
			aria-label={label && `${label}: ${text}`}
		>
			{text}
		</Menu.RadioItem>
	);
}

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
					<Menu.Label>Sentences</Menu.Label>
					{sample(latinSentence)}
					{sample('The quick brown fox jumps over the lazy dog.')}
					<Menu.Label>Alphabets</Menu.Label>
					{sample('ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'Uppercase alphabet')}
					{sample('abcdefghijklmnopqrstuvwxyz', 'Lowercase alphabet')}
					<Menu.Label>Numbers</Menu.Label>
					{sample('0123456789', 'Numbers')}
					<Menu.Label>Symbols</Menu.Label>
					{sample("!@#$%^&*()_+-=[]{}|;':,./<>?", 'Symbols')}
				</Menu.RadioGroup>
			</Menu.Dropdown>
		</Menu>
	);
}
