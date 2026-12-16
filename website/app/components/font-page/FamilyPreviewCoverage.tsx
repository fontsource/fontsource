import { observer, useValue } from '@legendapp/state/react';
import { useDebouncedValue } from '@mantine/hooks';
import { IconAlertTriangle } from '@tabler/icons-react';
import { useMemo } from 'react';
import { Link } from 'react-router';

import {
	createRegistryCodepointMatcher,
	findUnmappedCharacters,
	usesNameLigatures,
} from '@/utils/registry';
import classes from './FamilyPreview.module.css';
import { usePreviewEditor } from './FamilyPreviewContext';
import {
	getActiveCapabilities,
	getActivePreviewText,
} from './FamilyPreviewState';

const visibleItemLimit = 6;
const visibleNameLength = 32;

const truncateName = (value: string) => {
	const characters = Array.from(value);
	return characters.length > visibleNameLength
		? `${characters.slice(0, visibleNameLength - 1).join('')}…`
		: value;
};

const formatUnsupportedCharacters = (characters: string[]) =>
	characters
		.slice(0, visibleItemLimit)
		.map((character) =>
			/^\p{M}+$/u.test(character) ? `◌${character}` : character,
		)
		.join(' ');

const PreviewCoverage = observer(() => {
	const model = usePreviewEditor();
	const activeText = useValue(() => getActivePreviewText(model));
	const capabilities = useValue(() => getActiveCapabilities(model));
	const [text] = useDebouncedValue(activeText, 300);
	const catalogNames = useMemo(
		() => new Set(model.symbolNames ?? []),
		[model.symbolNames],
	);
	const checksSymbolNames = usesNameLigatures(model.registry);
	const supportsCodepoint = useMemo(
		() =>
			capabilities && !checksSymbolNames
				? createRegistryCodepointMatcher(capabilities)
				: undefined,
		[capabilities, checksSymbolNames],
	);
	const unmapped = useMemo(
		() =>
			supportsCodepoint
				? findUnmappedCharacters(text, capabilities, supportsCodepoint)
				: [],
		[capabilities, supportsCodepoint, text],
	);

	if (!text.trim()) {
		return null;
	}

	let title: string;
	let message: string;

	if (checksSymbolNames) {
		if (catalogNames.size === 0) {
			return null;
		}
		const names = Array.from(new Set(text.trim().split(/\s+/u)));
		const unknownNames = names.filter((name) => !catalogNames.has(name));
		if (unknownNames.length === 0) {
			return null;
		}

		title =
			unknownNames.length === 1
				? '1 symbol name isn’t recognized'
				: `${unknownNames.length.toLocaleString('en')} symbol names aren’t recognized`;
		message = `${unknownNames
			.slice(0, visibleItemLimit)
			.map(truncateName)
			.join(', ')}${unknownNames.length > visibleItemLimit ? ', …' : ''}`;
	} else {
		if (unmapped.length === 0) {
			return null;
		}

		title =
			unmapped.length === 1
				? '1 character isn’t supported by this font'
				: `${unmapped.length.toLocaleString('en')} characters aren’t supported by this font`;
		message = `${formatUnsupportedCharacters(unmapped)}${unmapped.length > visibleItemLimit ? ' …' : ''}`;
	}

	return (
		<div className={classes.coverageWarning} role="status" aria-atomic="true">
			<IconAlertTriangle aria-hidden="true" size={18} stroke={1.8} />
			<p>
				<strong>{title}</strong>
				<span>{message}</span>
			</p>
			<Link to={`/fonts/${model.metadata.id}/glyphs`}>
				{model.familyKind === 'symbols' ? 'Browse symbols' : 'Browse glyphs'}
			</Link>
		</div>
	);
});

export { PreviewCoverage };
