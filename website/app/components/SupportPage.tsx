import { Button } from '@mantine/core';
import { IconBrandGithub, IconMail } from '@tabler/icons-react';
import { Link } from 'react-router';

import { formatCodepoint } from '@/utils/font-labels';
import classes from './SupportPage.module.css';

const heart = [
	'ABC   DEF',
	'GHIJK LMNOP',
	'QRSTUVWXYZ&',
	'abcdefghijk',
	'lmnopqrst',
	'uvwxyz0',
	'12345',
	'678',
	'9',
];

function CharacterHeart() {
	return (
		<div className={classes.specimen} aria-hidden="true">
			{heart.map((row) => (
				<div key={row}>
					{Array.from(row, (character) =>
						character === ' ' ? (
							' '
						) : (
							<span
								key={character}
								data-unicode={`${character} · ${formatCodepoint(character.charCodeAt(0))}`}
							>
								{character}
							</span>
						),
					)}
				</div>
			))}
		</div>
	);
}

export function SupportPage() {
	return (
		<div className={classes.page}>
			<header className={classes.intro}>
				<div>
					<h1>Support Fontsource</h1>
					<p>
						Your support keeps Fontsource free and up to date so anyone can
						download open-source fonts for design work or host them on their own
						website.
					</p>
					<Button
						component="a"
						className={classes.sponsor}
						href="https://github.com/sponsors/ayuhito"
						size="md"
						classNames={{ label: classes.buttonLabel }}
						leftSection={<IconBrandGithub aria-hidden size={20} />}
					>
						Sponsor on GitHub
					</Button>
					<p className={classes.frequency}>
						Choose a one-time or monthly contribution.
					</p>
				</div>
				<CharacterHeart />
			</header>

			<div className={classes.details}>
				<section>
					<h2>What you help maintain</h2>
					<dl>
						<dt>Hosting and storage</dt>
						<dd>
							Our <Link to="/docs/api/introduction">public API</Link> serves
							fonts and metadata. We keep older releases available so you can
							use the version you need.
						</dd>
						<dt>Font updates</dt>
						<dd>
							We check new font releases, generate CSS and publish updated
							packages on npm.
						</dd>
						<dt>Tools and maintenance</dt>
						<dd>
							We fix bugs, update the docs and build{' '}
							<Link to="/tools">tools</Link> for converting and optimizing fonts
							in your browser.
						</dd>
						<dt>Fontsource Digest</dt>
						<dd>
							Every other Thursday, we round up open-source fonts, typography
							articles and tools for designers and developers in our{' '}
							<Link to="/newsletter">free newsletter</Link>.
						</dd>
					</dl>
				</section>
				<section className={classes.contact}>
					<h2>Contact us</h2>
					<a href="mailto:hello@ayuhito.com">
						<IconMail aria-hidden size={18} />
						<span>
							hello@
							<wbr />
							ayuhito.com
						</span>
					</a>
				</section>
			</div>
		</div>
	);
}
