import {
	Group,
	Text,
	UnstyledButton,
	useComputedColorScheme,
	useMantineColorScheme,
} from '@mantine/core';

import type { IconProps } from '@/components/icons';
import { IconMoon, IconSun } from '@/components/icons';
import { IconAction } from '@/design-system/controls/IconAction';
import classes from './ThemeButton.module.css';

const ColorSchemeIcons = (props: IconProps) => (
	<>
		<span className={classes.moonIcon} aria-hidden="true">
			<IconMoon {...props} />
		</span>
		<span className={classes.sunIcon} aria-hidden="true">
			<IconSun {...props} />
		</span>
	</>
);

function useThemeAction() {
	const { setColorScheme } = useMantineColorScheme();
	const dark = useComputedColorScheme('light') === 'dark';
	return {
		label: dark ? 'Light Mode' : 'Dark Mode',
		toggle: () => setColorScheme(dark ? 'light' : 'dark'),
	};
}
export const ThemeButton = (props: IconProps) => {
	const { label, toggle } = useThemeAction();
	return (
		<IconAction
			label={`Switch to ${label}`}
			variant="transparent"
			size={40}
			onClick={toggle}
			icon={<ColorSchemeIcons {...props} />}
		/>
	);
};
export const ThemeButtonMobile = ({ ...others }: IconProps) => {
	const { toggle } = useThemeAction();
	return (
		<UnstyledButton className={classes.button} onClick={toggle}>
			<Group gap="xs">
				<span className={classes.mobileIcon} aria-hidden="true">
					<ColorSchemeIcons {...others} />
				</span>
				<Text>
					<span className={classes.lightLabel}>Dark Mode</span>
					<span className={classes.darkLabel}>Light Mode</span>
				</Text>
			</Group>
		</UnstyledButton>
	);
};
