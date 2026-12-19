import { ActionIcon, Tooltip } from '@mantine/core';
import type { CSSProperties, ReactNode } from 'react';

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
	color,
	variant = 'subtle',
	size = 'lg',
	className,
	tooltip = label,
	...button
}: IconProps & {
	onClick: () => void;
	disabled?: boolean;
	color?: 'gray' | 'red' | 'purple.0';
	variant?: 'transparent' | 'subtle' | 'filled';
	size?: number | 'lg' | 'md';
	className?: string;
	style?: CSSProperties;
	tooltip?: string;
	'aria-pressed'?: boolean;
}) {
	return (
		<Tooltip
			label={tooltip}
			events={{ hover: true, focus: true, touch: false }}
		>
			<ActionIcon
				type="button"
				className={`${classes.action} ${className ?? ''}`}
				variant={variant}
				size={size}
				color={color ?? (variant === 'subtle' ? 'gray' : undefined)}
				aria-label={label}
				disabled={disabled}
				onClick={onClick}
				{...button}
			>
				{icon}
			</ActionIcon>
		</Tooltip>
	);
}
export function IconLink({ label, icon, href }: IconProps & { href: string }) {
	return (
		<Tooltip label={label} events={{ hover: true, focus: true, touch: false }}>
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
