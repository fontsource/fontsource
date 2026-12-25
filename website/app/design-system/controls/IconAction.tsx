import { ActionIcon, Tooltip } from '@mantine/core';
import type { CSSProperties, ReactNode } from 'react';
import { NavLink } from 'react-router';

import classes from './IconAction.module.css';

const tooltipEvents = { hover: true, focus: true, touch: false };

export const navigationIconProps = {
	className: classes.navigation,
	variant: 'transparent',
	size: 40,
} as const;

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
		<Tooltip label={tooltip} events={tooltipEvents}>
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

type IconLinkProps = IconProps &
	({ href: string; to?: never } | { to: string; href?: never });

export function IconLink({ label, icon, href, to }: IconLinkProps) {
	const props = {
		...navigationIconProps,
		className: `${classes.action} ${navigationIconProps.className}`,
		'aria-label': label,
	};
	return (
		<Tooltip label={label} events={tooltipEvents}>
			{to !== undefined ? (
				<ActionIcon component={NavLink} to={to} {...props}>
					{icon}
				</ActionIcon>
			) : (
				<ActionIcon
					component="a"
					href={href}
					target="_blank"
					rel="noreferrer"
					{...props}
				>
					{icon}
				</ActionIcon>
			)}
		</Tooltip>
	);
}
