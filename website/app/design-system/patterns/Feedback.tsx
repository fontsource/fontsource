import { Button } from '@mantine/core';
import type { ReactNode } from 'react';

import classes from './Feedback.module.css';

export function Feedback({
	children,
	title,
	retry,
	role = 'status',
	id,
}: {
	children: ReactNode;
	title?: string;
	retry?: () => void;
	role?: 'status' | 'alert';
	id?: string;
}) {
	return (
		<div className={classes.feedback} id={id} role={role} aria-atomic="true">
			<div>
				{title && <strong>{title}</strong>}
				{children}
			</div>
			{retry && (
				<Button variant="subtle" onClick={() => retry()}>
					Try again
				</Button>
			)}
		</div>
	);
}
