import { ActionIcon, Tooltip } from '@mantine/core';
import type { ReactNode } from 'react';

import classes from './IconAction.module.css';

interface IconProps {
	label: string;
	icon: ReactNode;
}
export function IconAction({
	label,
	icon,
	onClick,
	disabled,
	color = 'gray',
}: IconProps & {
	onClick: () => void;
	disabled?: boolean;
	color?: 'gray' | 'red';
}) {
	return (
		<Tooltip label={label}>
			<ActionIcon
				className={classes.action}
				variant="subtle"
				size="lg"
				color={color}
				aria-label={label}
				disabled={disabled}
				onClick={onClick}
			>
				{icon}
			</ActionIcon>
		</Tooltip>
	);
}
export function IconLink({ label, icon, href }: IconProps & { href: string }) {
	return (
		<Tooltip label={label}>
			<ActionIcon
				className={classes.action}
				component="a"
				href={href}
				target="_blank"
				rel="noreferrer"
				variant="transparent"
				size={40}
				aria-label={label}
			>
				{icon}
			</ActionIcon>
		</Tooltip>
	);
}
