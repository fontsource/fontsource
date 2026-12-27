import { Button } from '@mantine/core';
import { IconBrandGithub, IconMail } from '@tabler/icons-react';
import { useId, useState } from 'react';
import { Link } from 'react-router';

import { formatCodepoint } from '@/utils/registry';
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
	const name = useId();
	const [selected, setSelected] = useState('');

	return (
		<fieldset
			className={classes.specimen}
			aria-label="Select a character to see its Unicode value"
		>
			{heart.map((row) => (
				<div key={row}>
					{Array.from(row, (character) =>
						character === ' ' ? (
							' '
						) : (
							<label key={character}>
								<input
									type="radio"
									name={name}
									value={character}
									onChange={() => setSelected(character)}
								/>
								{character}
							</label>
						),
					)}
				</div>
			))}
			<output>
				{selected && `${selected} · ${formatCodepoint(selected.charCodeAt(0))}`}
			</output>
		</fieldset>
	);
}

export function SupportPage() {
	return (
		<div className={classes.page}>
			<header className={classes.intro}>
				<div>
					<h1>Support Fontsource</h1>
					<p>
						Fontsource makes it easy to find open-source fonts, download them
						for your designs and host them on your own website. Your support
						keeps the project free and up to date.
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
						Choose a one-time or monthly contribution on GitHub.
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
							font files and metadata to this site and other apps. We keep older
							releases available so you can use the version you need.
						</dd>
						<dt>Font updates</dt>
						<dd>
							When designers release new versions, we check the files, generate
							the CSS and publish updated packages on npm.
						</dd>
						<dt>Tools and maintenance</dt>
						<dd>
							We fix bugs, update the docs and build{' '}
							<Link to="/tools">tools</Link> for converting and optimizing fonts
							in your browser.
						</dd>
					</dl>
				</section>
				<section className={classes.contact}>
					<h2>Contact us</h2>
					<p>Let us know if you need any help.</p>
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
