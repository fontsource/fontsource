import { IconAlertTriangle } from '@tabler/icons-react';
import type { ReactNode } from 'react';

import { formatCodepoint } from '@/utils/font-labels';
import { visibleCharacter } from '@/utils/registry';
import classes from './CharacterCoverage.module.css';

function truncateName(value: string) {
	const characters = Array.from(value);
	return characters.length > 32
		? `${characters.slice(0, 31).join('')}…`
		: value;
}

export function CharacterCoverage({
	items,
	kind = 'characters',
	children,
}: {
	items: readonly string[];
	kind?: 'characters' | 'symbols' | 'codepoints';
	children?: ReactNode;
}) {
	if (!items.length) {
		return null;
	}
	const symbols = kind === 'symbols';
	const count = items.length.toLocaleString('en');
	const title = symbols
		? items.length === 1
			? '1 symbol name isn’t recognized'
			: `${count} symbol names aren’t recognized`
		: items.length === 1
			? '1 character isn’t supported by this font'
			: `${count} characters aren’t supported by this font`;
	const limit = kind === 'codepoints' ? 8 : 6;
	const examples = items.slice(0, limit).map((item) => {
		if (symbols) {
			return truncateName(item);
		}
		const character = visibleCharacter(item);
		return kind === 'codepoints'
			? `${character} (${formatCodepoint(item.codePointAt(0) ?? 0)})`
			: character;
	});
	return (
		<div className={classes.coverageWarning}>
			<IconAlertTriangle aria-hidden size={18} stroke={1.8} />
			<p role="status" aria-atomic="true">
				<strong>{title}</strong>
				<span>
					<bdi>
						{examples.join(kind === 'characters' ? ' ' : ', ')}
						{items.length > limit ? '…' : ''}
					</bdi>
					{kind === 'codepoints' && '. Your browser may use another font.'}
				</span>
			</p>
			{children}
		</div>
	);
}
