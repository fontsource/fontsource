import { useValue } from '@legendapp/state/react';
import { Button, Menu, TextInput } from '@mantine/core';
import { Fragment } from 'react';

import { IconCaret } from '@/components/icons';
import { previewText } from '@/utils/preview-text';
import type { SearchState } from './observables';
import classes from './PreviewTextInput.module.css';

const samples = [
	{
		label: 'Sentences',
		values: [
			previewText.language.fallback,
			'The quick brown fox jumps over the lazy dog.',
		],
	},
	{
		label: 'Alphabets',
		values: ['ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz'],
	},
	{ label: 'Numbers', values: ['0123456789'] },
	{ label: 'Symbols', values: ["!@#$%^&*()_+-=[]{}|;':,./<>?"] },
];

export function PreviewTextInput({ state$ }: { state$: SearchState }) {
	const value = useValue(state$.preview.customValue);

	return (
		<div className={classes.wrapper}>
			<Menu
				shadow="xs"
				position="bottom-start"
				middlewares={{ shift: { crossAxis: true } }}
			>
				<Menu.Target>
					<Button
						variant="subtle"
						className={classes.button}
						rightSection={<IconCaret aria-hidden="true" />}
					>
						Samples
					</Button>
				</Menu.Target>
				<Menu.Dropdown className={classes.samples}>
					<Menu.Item onClick={() => state$.preview.customValue.set('')}>
						Automatic
					</Menu.Item>
					{samples.map(({ label, values }) => (
						<Fragment key={label}>
							<Menu.Label>{label}</Menu.Label>
							{values.map((sample) => (
								<Menu.Item
									key={sample}
									onClick={() => state$.preview.customValue.set(sample)}
								>
									{sample}
								</Menu.Item>
							))}
						</Fragment>
					))}
				</Menu.Dropdown>
			</Menu>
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
		</div>
	);
}
