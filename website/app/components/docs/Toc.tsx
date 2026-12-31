import { Stack } from '@mantine/core';
import { IconExternalLink } from '@tabler/icons-react';
import type { TOCItemType } from 'fumadocs-core/toc';
import { AnchorProvider, TOCItem } from 'fumadocs-core/toc';
import type { CSSProperties } from 'react';

import { CarbonAd } from '@/components/CarbonAd';
import classes from './Toc.module.css';

interface TocProps {
	toc: TOCItemType[];
	editUrl: string;
}

export const Toc = (props: TocProps) => (
	<TocNavigation
		{...props}
		sponsor={<CarbonAd className={classes.sponsor} />}
	/>
);

const depthStyle = (depth: number): CSSProperties & { '--depth': number } => ({
	'--depth': Math.max(depth - 2, 0),
});

export const TocNavigation = ({
	toc,
	editUrl,
	sponsor,
}: TocProps & { sponsor?: React.ReactNode }) => (
	<aside className={classes.aside}>
		{toc.length > 0 && (
			<AnchorProvider toc={toc} single>
				<nav className={classes.toc} aria-label="On this page">
					<p className={classes.title}>On this page</p>
					{toc.map((item) => (
						<TOCItem
							key={item.url}
							href={item.url}
							className={classes.item}
							style={depthStyle(item.depth)}
						>
							{item.title}
						</TOCItem>
					))}
				</nav>
			</AnchorProvider>
		)}
		<Stack className={classes.actions} gap={9}>
			<a
				href={editUrl}
				target="_blank"
				rel="noreferrer"
				className={classes.action}
			>
				<span>Edit this page on GitHub</span>
				<IconExternalLink size={14} stroke={1.8} aria-hidden="true" />
			</a>
		</Stack>
		{sponsor}
	</aside>
);
