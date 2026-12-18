import { Group, UnstyledButton } from '@mantine/core';
import { IconCopy, IconFileText } from '@tabler/icons-react';

import { useCopyFeedback } from '@/design-system/controls/CopyAction';
import classes from './PageActions.module.css';

export const PageActions = ({ markdownUrl }: { markdownUrl: string }) => {
	const { copy, copied, error } = useCopyFeedback();
	const fetchMarkdown = async () => {
		const response = await fetch(markdownUrl);
		if (!response.ok) {
			throw new Error('Markdown request failed');
		}
		return response.text();
	};
	return (
		<Group
			component="nav"
			className={classes.actions}
			gap={0}
			aria-label="Page actions"
		>
			<UnstyledButton
				type="button"
				className={classes.action}
				onClick={() => copy(fetchMarkdown)}
			>
				<IconCopy size={16} stroke={1.8} aria-hidden="true" />
				<span aria-live="polite" aria-atomic="true">
					{copied
						? 'Copied Markdown'
						: error
							? 'Copy failed — retry'
							: 'Copy Markdown'}
				</span>
			</UnstyledButton>
			<UnstyledButton
				component="a"
				href={markdownUrl}
				className={classes.action}
			>
				<IconFileText size={16} stroke={1.8} aria-hidden="true" />
				<span>View Markdown</span>
			</UnstyledButton>
		</Group>
	);
};
