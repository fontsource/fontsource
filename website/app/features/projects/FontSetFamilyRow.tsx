import { ActionIcon, Tooltip } from '@mantine/core';
import { IconExternalLink, IconX } from '@tabler/icons-react';
import { Link } from 'react-router';

import { formatFontLabel } from '@/utils/font-labels';
import classes from './CurrentProjectPage.module.css';
import type { ResolvedFontSetFamily } from './model';
import { getCdnStylesheetUrl } from './output';

interface RowProps {
	busy: boolean;
	item: ResolvedFontSetFamily;
	onRemove: () => void;
}

export function RemoveFamily({
	family,
	busy,
	onRemove,
}: {
	family: string;
	busy: boolean;
	onRemove: () => void;
}) {
	const label = `Remove ${family} from font set`;
	return (
		<Tooltip label={label}>
			<ActionIcon
				variant="subtle"
				size="lg"
				color="gray"
				aria-label={label}
				disabled={busy}
				onClick={onRemove}
			>
				<IconX size={18} aria-hidden />
			</ActionIcon>
		</Tooltip>
	);
}

const FontSetFamilyRow = (props: RowProps) => (
	<FontSetRow {...props} stylesheet={getCdnStylesheetUrl(props.item)} />
);

export const FontSetRow = ({
	busy,
	item,
	onRemove,
	stylesheet,
}: RowProps & { stylesheet?: string }) => {
	const useSpecimenFont =
		item.classification !== 'symbols' || Boolean(item.previewText);
	return (
		<article className={classes.fontRow}>
			{useSpecimenFont && stylesheet && (
				<link rel="stylesheet" href={stylesheet} />
			)}
			<div
				className={classes.specimen}
				style={
					useSpecimenFont
						? {
								fontFamily: `${JSON.stringify(item.fontFamily)}, var(--mantine-font-family)`,
							}
						: undefined
				}
			>
				{item.previewText ?? item.family}
			</div>
			<div className={classes.fontDetails}>
				<h2>
					<Link to={`/fonts/${item.familyId}`}>{item.family}</Link>
				</h2>
				<p>
					{item.designer ? `By ${item.designer} · ` : ''}
					{formatFontLabel(item.classification)}
				</p>
				<div className={classes.rowActions}>
					{item.license.url ? (
						<a href={item.license.url} target="_blank" rel="noreferrer">
							{item.license.id}
							<IconExternalLink aria-hidden size={14} />
						</a>
					) : (
						<Link to={`/fonts/${item.familyId}/about#license`}>
							View license
						</Link>
					)}
					<Link
						to={`/fonts/${item.familyId}/use?tab=web`}
						aria-label={`Developer setup for ${item.family}`}
					>
						Developer setup
					</Link>
				</div>
			</div>
			<RemoveFamily family={item.family} busy={busy} onRemove={onRemove} />
		</article>
	);
};

export { FontSetFamilyRow };
