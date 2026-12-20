import type { ContainerProps } from '@mantine/core';
import { Box, Container, Group } from '@mantine/core';
import { Link } from 'react-router';

import { LogoText } from '@/components/logo/LogoText';
import classes from './Footer.module.css';
import { IconBar } from './IconBar';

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
					<Group gap="md" justify="right">
						<FooterNavLink label="Fonts" to="/" />
						<FooterNavLink label="Categories" to="/browse" />
						<FooterNavLink label="Documentation" to="/docs" />
						<FooterNavLink label="Privacy Policy" to="/privacy" />
						<IconBar />
					</Group>
				</Box>
			</Container>
		</Box>
	);
};
