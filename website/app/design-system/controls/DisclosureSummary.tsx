import { IconChevronRight } from '@tabler/icons-react';
import type { ReactNode } from 'react';

import classes from './DisclosureSummary.module.css';

export function DisclosureSummary({ children }: { children: ReactNode }) {
	return (
		<summary className={classes.summary}>
			<IconChevronRight aria-hidden size={16} />
			<span>{children}</span>
		</summary>
	);
}
