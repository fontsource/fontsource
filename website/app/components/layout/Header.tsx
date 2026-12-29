import { useValue } from '@legendapp/state/react';
import type { ContainerProps } from '@mantine/core';
import {
	Box,
	Burger,
	Container,
	Divider,
	Group,
	ScrollArea,
	Stack,
	UnstyledButton,
} from '@mantine/core';
import { useDisclosure, useHotkeys, useMediaQuery } from '@mantine/hooks';
import { IconStack2 } from '@tabler/icons-react';
import { type ReactNode, useEffect, useRef } from 'react';
import { Link, NavLink, useLocation } from 'react-router';

import { LogoText } from '@/components/logo/LogoText';
import { IconLink } from '@/design-system/controls/IconAction';
import { useCurrentProjectStore } from '@/features/projects/CurrentProjectProvider';
import classes from './Header.module.css';
import { HeaderSearch } from './HeaderSearch';
import { githubLink, IconBar, supportLink } from './IconBar';
import { ThemeButton } from './ThemeButton';

interface HeaderNavLinkProps {
	label: string;
	icon?: ReactNode;
	to: string;
	toggle?: () => void;
}

const HeaderNavLink = ({ label, icon, to, toggle }: HeaderNavLinkProps) => {
	return (
		<NavLink
			to={to}
			prefetch="intent"
			className={classes.link}
			onClick={toggle}
		>
			{icon}
			{label}
		</NavLink>
	);
};

export function HeaderIconBar({ count }: { count: number }) {
	const label =
		count > 0
			? `Font Set, ${count} ${count === 1 ? 'font' : 'fonts'}`
			: 'Font Set';

	return (
		<IconBar>
			<IconLink
				to="/selected-fonts"
				label={label}
				icon={
					<>
						<IconStack2 aria-hidden size={20} stroke={1.8} />
						{count > 0 && (
							<span className={classes.selectedCount} aria-hidden>
								{count > 99 ? '99+' : count}
							</span>
						)}
					</>
				}
			/>
		</IconBar>
	);
}

function PrimaryLinks({ toggle }: { toggle?: () => void }) {
	return (
		<>
			<HeaderNavLink label="Fonts" to="/" toggle={toggle} />
			<HeaderNavLink label="Tools" to="/tools" toggle={toggle} />
			<HeaderNavLink label="Documentation" to="/docs" toggle={toggle} />
			<HeaderNavLink label="Newsletter" to="/newsletter" toggle={toggle} />
		</>
	);
}

interface MobileHeaderProps {
	onEscape: () => void;
	toggle: () => void;
	selectedLabel: string;
}

const MobileHeader = ({
	toggle,
	selectedLabel,
	onEscape,
}: MobileHeaderProps) => {
	useHotkeys([['Escape', onEscape]]);

	return (
		<ScrollArea.Autosize mah="95vh" className={classes['mobile-links']}>
			<Stack component="nav" aria-label="Main" gap={4} py={4}>
				<PrimaryLinks toggle={toggle} />
				<HeaderNavLink label="Privacy Policy" to="/privacy" toggle={toggle} />
				<Divider mx={12} />
				<HeaderNavLink
					to="/selected-fonts"
					label={selectedLabel}
					icon={<IconStack2 aria-hidden size={20} stroke={1.8} />}
					toggle={toggle}
				/>
				<ThemeButton mobileClassName={classes.link} />
				<UnstyledButton
					component="a"
					className={classes.link}
					href={githubLink.href}
					target="_blank"
					rel="noreferrer"
				>
					{githubLink.icon}
					{githubLink.label}
				</UnstyledButton>
				<HeaderNavLink {...supportLink} toggle={toggle} />
			</Stack>
		</ScrollArea.Autosize>
	);
};

export const Header = ({ ...other }: ContainerProps) => {
	const [opened, { toggle, close }] = useDisclosure(false);
	const burger = useRef<HTMLButtonElement>(null);
	const desktop = useMediaQuery('(min-width: 62em)');
	useEffect(() => {
		if (desktop) {
			close();
		}
	}, [desktop, close]);
	const projectStore = useCurrentProjectStore();
	const projectCount = useValue(() =>
		projectStore.ready$.get() ? projectStore.getItems().length : 0,
	);
	const selectedLabel =
		projectCount > 0 ? `Font Set (${projectCount})` : 'Font Set';
	const isFontPage = useLocation().pathname.startsWith('/fonts/');

	return (
		<>
			<Box component="header" className={classes.header}>
				<Container className={classes.inner} {...other}>
					<Link
						className={classes.logo}
						to="/"
						prefetch="intent"
						aria-label="Fontsource home"
					>
						<LogoText height={31} isHeader />
					</Link>
					{isFontPage && <HeaderSearch />}
					<Group
						gap={20}
						h="100%"
						wrap="nowrap"
						visibleFrom="md"
						className={classes.navigation}
					>
						<nav aria-label="Main">
							<PrimaryLinks />
						</nav>
						<HeaderIconBar count={projectCount} />
					</Group>
					<Burger
						hiddenFrom="md"
						ref={burger}
						aria-expanded={opened}
						className={classes.burger}
						opened={opened}
						onClick={toggle}
						size="sm"
						aria-label={opened ? 'Close navigation' : 'Open navigation'}
					/>
				</Container>
			</Box>
			{opened && (
				<MobileHeader
					toggle={toggle}
					selectedLabel={selectedLabel}
					onEscape={() => {
						close();
						burger.current?.focus();
					}}
				/>
			)}
		</>
	);
};
