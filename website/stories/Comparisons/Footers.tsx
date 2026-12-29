import { Group } from '@mantine/core';
import { IconArrowRight } from '@tabler/icons-react';
import { Link } from 'react-router';

import { githubLink, IconBar, supportLink } from '@/components/layout/IconBar';
import { ThemeButton } from '@/components/layout/ThemeButton';
import { LogoText } from '@/components/logo/LogoText';
import { IconLink } from '@/design-system/controls/IconAction';
import styles from './Footers.module.css';

const explore = (
	<>
		<Link to="/">Fonts</Link>
		<Link to="/browse">Categories</Link>
		<Link to="/tools">Tools</Link>
	</>
);
const docs = <Link to="/docs">Documentation</Link>;
const api = <Link to="/docs/api/introduction">API</Link>;
const privacy = <Link to="/privacy">Privacy Policy</Link>;
const utilities = (
	<Group gap={4} wrap="nowrap">
		<ThemeButton />
		<IconLink {...githubLink} />
	</Group>
);

function Brand({ adaptive }: { adaptive?: boolean }) {
	return (
		<Link to="/" aria-label="Fontsource home">
			<LogoText isHeader={adaptive} />
		</Link>
	);
}

function Sponsor({ label = 'Sponsor' }: { label?: string }) {
	return (
		<Link className={styles.sponsor} to={supportLink.to}>
			{supportLink.icon}
			{label}
		</Link>
	);
}

export function EvolutionFooter({
	digest = false,
	feedback = 'motion',
}: {
	digest?: boolean;
	feedback?: 'plain' | 'links' | 'motion';
}) {
	return (
		<footer className={styles.navy} data-feedback={feedback}>
			<div className={styles.stack}>
				<div className={styles.row}>
					<Brand />
					<nav className={styles.links}>
						{explore}
						{docs}
						{api}
					</nav>
				</div>
				<div className={styles.row}>
					{digest && (
						<Link to="/newsletter" className={styles.digest}>
							<strong>
								Newsletter <IconArrowRight size={16} aria-hidden />
							</strong>
							<span>
								Font picks, tools and typography news in your inbox every other
								Thursday.
							</span>
						</Link>
					)}
					<div className={digest ? styles.actions : styles.links}>
						<Sponsor label={digest ? 'Sponsor' : 'Donate'} />
						{privacy}
						{digest && utilities}
					</div>
					{!digest && utilities}
				</div>
			</div>
		</footer>
	);
}

export const footers = {
	'A · Compact': (
		<footer className={styles.navy}>
			<div className={styles.row}>
				<Brand />
				<nav className={styles.links}>
					{explore}
					{docs}
					{privacy}
				</nav>
				<IconBar />
			</div>
		</footer>
	),
	'B · Two rows': <EvolutionFooter />,
	'C · Directory': (
		<footer className={styles.navy}>
			<div className={styles.directory}>
				<div className={styles.brand}>
					<Brand />
					<Sponsor />
					<ThemeButton />
				</div>
				<div>
					<h3>Explore</h3>
					{explore}
				</div>
				<div>
					<h3>Resources</h3>
					{docs}
					{api}
				</div>
				<div>
					<h3>Project</h3>
					<a href={githubLink.href}>{githubLink.label}</a>
					{privacy}
				</div>
			</div>
		</footer>
	),
	'D · Index': (
		<footer className={styles.paper}>
			<div className={styles.index}>
				<div className={styles.brand}>
					<Brand adaptive />
					{utilities}
				</div>
				<div>
					<div className={styles.group}>
						<h3>Explore</h3>
						<div className={styles.links}>{explore}</div>
					</div>
					<div className={styles.group}>
						<h3>Develop</h3>
						<div className={styles.links}>
							{docs}
							{api}
						</div>
					</div>
					<div className={styles.group}>
						<h3>Project</h3>
						<div className={styles.links}>
							<Sponsor label="Make a donation" />
							{privacy}
						</div>
					</div>
				</div>
			</div>
		</footer>
	),
};
