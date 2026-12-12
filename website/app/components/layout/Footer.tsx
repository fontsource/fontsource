import type { ActionIconProps, ContainerProps } from '@mantine/core';
import { ActionIcon, Box, Container, Group, Tooltip } from '@mantine/core';
import { Link } from 'react-router';

import { IconDiscord, IconGithub } from '@/components/icons';
import { LogoText } from '@/components/logo/LogoText';
import classes from './Footer.module.css';
import { ThemeButton } from './ThemeButton';

interface IconProps extends ActionIconProps {
	label: string;
	icon: React.ReactNode;
	href: string;
}

const Icon = ({ label, icon, href, ...others }: IconProps) => {
	return (
		<Tooltip label={label}>
			<ActionIcon
				component="a"
				href={href}
				target="_blank"
				rel="noreferrer"
				variant="transparent"
				size={40}
				aria-label={label}
				{...others}
			>
				{icon}
			</ActionIcon>
		</Tooltip>
	);
};

interface FooterNavLinkProps {
	label: string;
	to: string;
}

const FooterNavLink = ({ label, to }: FooterNavLinkProps) => {
	return (
		<Link to={to} className={classes.link} prefetch="intent">
			{label}
		</Link>
	);
};

export const Footer = ({ ...other }: ContainerProps) => {
	// TODO: Sponsors
	// <FooterNavLink label="Sponsors" to="/sponsors" />

	return (
		<Box component="footer" className={classes.header} {...other}>
			<Container className={classes.inner}>
				<Link
					to="/"
					prefetch="intent"
					className={classes.logo}
					aria-label="Fontsource home"
				>
					<LogoText height={31} />
				</Link>
				<Box className={classes.links}>
					<Tooltip.Group openDelay={600} closeDelay={100}>
						<Group gap="md" justify="right">
							<FooterNavLink label="Fonts" to="/" />
							<FooterNavLink label="Categories" to="/browse" />
							<FooterNavLink label="Documentation" to="/docs" />
							<FooterNavLink label="Privacy Policy" to="/privacy" />
							<Group gap={4} wrap="nowrap">
								<ThemeButton stroke="white" />
								<Icon
									label="GitHub"
									href="https://github.com/fontsource/fontsource"
									icon={<IconGithub stroke="white" />}
								/>
								<Icon
									label="Discord"
									href="/discord"
									icon={<IconDiscord stroke="white" />}
								/>
							</Group>
						</Group>
					</Tooltip.Group>
				</Box>
			</Container>
		</Box>
	);
};
