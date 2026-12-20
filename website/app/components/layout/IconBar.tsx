import { Group, Tooltip } from '@mantine/core';
import { IconBrandDiscord, IconBrandGithub } from '@tabler/icons-react';
import type { ReactNode } from 'react';

import { IconLink } from '@/design-system/controls/IconAction';
import { ThemeButton } from './ThemeButton';

export const communityLinks = [
	{
		label: 'GitHub',
		href: 'https://github.com/fontsource/fontsource',
		icon: <IconBrandGithub aria-hidden size={20} stroke={1.8} />,
	},
	{
		label: 'Discord',
		href: '/discord',
		icon: <IconBrandDiscord aria-hidden size={20} stroke={1.8} />,
	},
];

export function IconBar({ children }: { children?: ReactNode }) {
	return (
		<Tooltip.Group openDelay={600} closeDelay={100}>
			<Group gap={4} wrap="nowrap">
				{children}
				<ThemeButton />
				{communityLinks.map((link) => (
					<IconLink key={link.href} {...link} />
				))}
			</Group>
		</Tooltip.Group>
	);
}
