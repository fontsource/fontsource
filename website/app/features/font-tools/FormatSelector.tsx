import { Checkbox, Text } from '@mantine/core';

import { OptionGroup } from '@/design-system/controls/OptionGroup';
import classes from './FontWorkbench.module.css';

interface Formats {
	ttf: boolean;
	woff: boolean;
	woff2: boolean;
}

interface FormatSelectorProps {
	formats: Formats;
	onChange: (format: keyof Formats, checked: boolean) => void;
	disabled?: boolean;
}

const formatOptions = [
	{
		key: 'woff2',
		label: 'WOFF2',
		description: 'Modern browsers',
	},
	{ key: 'woff', label: 'WOFF', description: 'Older browsers' },
	{ key: 'ttf', label: 'TTF', description: 'Desktop apps' },
] as const;

export const FormatSelector = ({
	formats,
	onChange,
	disabled = false,
}: FormatSelectorProps) => {
	const hasFormat = Object.values(formats).some(Boolean);

	return (
		<OptionGroup title="Output formats">
			{formatOptions.map(({ key, label, description }) => (
				<Checkbox
					key={key}
					label={label}
					description={
						<span className={classes.supportingText}>{description}</span>
					}
					checked={formats[key]}
					disabled={disabled}
					onChange={({ currentTarget: { checked } }) => onChange(key, checked)}
				/>
			))}

			{!hasFormat && (
				<Text size="xs" className={classes.errorText} mt="xs" role="alert">
					Select at least one output format.
				</Text>
			)}
		</OptionGroup>
	);
};
