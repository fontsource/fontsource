import type { ContainerProps } from '@mantine/core';
import { Box, Container } from '@mantine/core';
import { IconArrowRight } from '@tabler/icons-react';
import { Link } from 'react-router';

import { LogoText } from '@/components/logo/LogoText';
import classes from './Footer.module.css';
import { IconBar, supportLink } from './IconBar';

export const Footer = (props: ContainerProps) => (
	<Box component="footer" className={classes.footer} {...props}>
		<Container className={classes.inner}>
			<div className={classes.row}>
				<Link
					to="/"
					prefetch="intent"
					className={classes.logo}
					aria-label="Fontsource home"
				>
					<LogoText height={31} />
				</Link>
				<nav aria-label="Footer" className={classes.links}>
					<Link prefetch="intent" to="/">
						Fonts
					</Link>
					<Link prefetch="intent" to="/browse">
						Categories
					</Link>
					<Link reloadDocument to="/browse#languages">
						Languages
					</Link>
					<Link prefetch="intent" to="/tools">
						Tools
					</Link>
					<Link prefetch="intent" to="/docs">
						Documentation
					</Link>
					<Link prefetch="intent" to="/docs/api/introduction">
						API
					</Link>
				</nav>
			</div>
			<div className={classes.row}>
				<Link to="/newsletter" prefetch="intent" className={classes.newsletter}>
					<strong>
						Newsletter <IconArrowRight size={16} aria-hidden />
					</strong>
					<span>
						Font picks, tools and typography news in your inbox every other
						Thursday.
					</span>
				</Link>
				<div className={classes.actions}>
					<Link
						to={supportLink.to}
						prefetch="intent"
						className={classes.sponsor}
					>
						{supportLink.icon} Sponsor
					</Link>
					<Link prefetch="intent" to="/privacy">
						Privacy Policy
					</Link>
					<IconBar showSupport={false} />
				</div>
			</div>
		</Container>
	</Box>
);
