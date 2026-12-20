import {
	UnstyledButton,
	useComputedColorScheme,
	useMantineColorScheme,
} from '@mantine/core';
import { useMounted } from '@mantine/hooks';
import { IconMoon, IconSun } from '@tabler/icons-react';

import {
	IconAction,
	navigationIconProps,
} from '@/design-system/controls/IconAction';
import classes from './ThemeButton.module.css';

const themeIcons = (
	<>
		<IconMoon className={classes.light} aria-hidden size={20} stroke={1.8} />
		<IconSun className={classes.dark} aria-hidden size={20} stroke={1.8} />
	</>
);

export function ThemeButton({ mobileClassName }: { mobileClassName?: string }) {
	const mounted = useMounted();
	const { setColorScheme } = useMantineColorScheme();
	const dark = useComputedColorScheme('light') === 'dark';
	const mode = dark ? 'Light Mode' : 'Dark Mode';
	const toggle = () => setColorScheme(dark ? 'light' : 'dark');

	if (mobileClassName) {
		return (
			<UnstyledButton className={mobileClassName} onClick={toggle}>
				{themeIcons}
				{mode}
			</UnstyledButton>
		);
	}

	return (
		<IconAction
			label={mounted ? `Switch to ${mode}` : 'Switch color scheme'}
			{...navigationIconProps}
			onClick={toggle}
			icon={themeIcons}
		/>
	);
}
