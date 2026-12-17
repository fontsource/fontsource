import type { ListRegistryLanguagesResponse } from '@fontsource-utils/api';
import { observer, useValue } from '@legendapp/state/react';
import { Button, Group, Menu, TextInput } from '@mantine/core';
import { type ChangeEvent, Fragment } from 'react';

import { IconCaret } from '@/components/icons';
import { previewText } from '@/utils/preview-text';
import type { SearchState } from './observables';
import classes from './PreviewTextInput.module.css';
import { catalogPreview, localeSamples } from './preview';

interface PreviewProps {
	state$: SearchState;
	languages?: ListRegistryLanguagesResponse;
}

function PreviewMenuItems({
	state$,
	languages,
	scope,
}: Required<PreviewProps> & { scope: string }) {
	const groups: Array<
		(typeof previewText.search.groups)[number] & { languageId?: string }
	> = languages.map((language) => {
		const name = language.preferredName ?? language.name;
		const options = localeSamples(language);
		if (language.sampleText?.short) {
			options.unshift({
				label: languages.length === 1 ? 'Sample' : name,
				value: language.sampleText.short,
			});
		}
		return { label: name, options, languageId: language.id };
	});
	groups.push(...previewText.search.groups);
	return groups.map(({ label: title, languageId, options }) => {
		return (
			options.length > 0 && (
				<Fragment key={languageId ?? title}>
					<Menu.Label c="var(--fs-muted)">{title}</Menu.Label>
					{options.map(({ label, value }) => (
						<Menu.Item
							key={value}
							onClick={() =>
								state$.preview.set({
									presetLabel: label,
									presetValue: value,
									forLanguages: scope,
									languageId,
									customValue: '',
								})
							}
						>
							<bdi>{value}</bdi>
						</Menu.Item>
					))}
				</Fragment>
			)
		);
	});
}

const PreviewSelector = observer(({ state$, languages = [] }: PreviewProps) => {
	const preview = useValue(state$.preview);
	const { label, scope, text } = catalogPreview(preview, languages);
	const input = {
		'aria-label': 'Custom preview text',
		placeholder: scope && !text ? 'No sample' : 'Try your text',
		dir: 'auto',
		value: preview.customValue,
		onChange: (event: ChangeEvent<HTMLInputElement>) =>
			state$.preview.customValue.set(event.currentTarget.value),
	};

	return (
		<Group
			className={classes.wrapper}
			gap={0}
			justify="space-between"
			wrap="nowrap"
		>
			<Menu shadow="xs" position="bottom-start">
				<Menu.Target>
					<Button
						aria-label={`Preview text: ${label}`}
						className={classes.button}
						rightSection={<IconCaret aria-hidden="true" />}
						styles={{
							inner: {
								justifyContent: 'space-between',
							},
						}}
					>
						{label}
					</Button>
				</Menu.Target>
				<Menu.Dropdown className={classes.samples}>
					<PreviewMenuItems
						languages={languages}
						state$={state$}
						scope={scope}
					/>
				</Menu.Dropdown>
			</Menu>
			<TextInput
				{...input}
				variant="unstyled"
				classNames={{ root: classes.inputRoot, input: classes.input }}
			/>
		</Group>
	);
});

export { PreviewSelector };
