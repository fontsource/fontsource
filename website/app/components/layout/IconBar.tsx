import { Group, Tooltip } from '@mantine/core';
import { IconBrandGithub, IconHeart } from '@tabler/icons-react';
import type { ReactNode } from 'react';

import { IconLink } from '@/design-system/controls/IconAction';
import { ThemeButton } from './ThemeButton';

export const githubLink = {
	label: 'GitHub',
	href: 'https://github.com/fontsource/fontsource',
	icon: <IconBrandGithub aria-hidden size={20} stroke={1.8} />,
};

export const supportLink = {
	label: 'Support Fontsource',
	to: '/support',
	icon: <IconHeart aria-hidden size={20} stroke={1.8} />,
};

export function IconBar({ children }: { children?: ReactNode }) {
	return (
		<Tooltip.Group openDelay={600} closeDelay={100}>
			<Group gap={4} wrap="nowrap">
				{children}
				<ThemeButton />
				<IconLink {...githubLink} />
				<IconLink {...supportLink} />
			</Group>
		</Tooltip.Group>
	);
}
