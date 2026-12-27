import { Button } from '@mantine/core';
import { IconBrandGithub, IconMail } from '@tabler/icons-react';
import { Link } from 'react-router';

import classes from './SupportPage.module.css';

export function SupportPage({ koFiUrl }: { koFiUrl?: string }) {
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
					<div className={classes.actions}>
						<Button
							component="a"
							href="https://github.com/sponsors/ayuhito"
							size="md"
							classNames={{ label: classes.buttonLabel }}
							leftSection={<IconBrandGithub aria-hidden size={20} />}
						>
							Sponsor on GitHub
						</Button>
						{koFiUrl && <a href={koFiUrl}>Support on Ko-fi</a>}
					</div>
					<p className={classes.frequency}>
						Choose a one-time or monthly contribution on GitHub.
					</p>
				</div>
				<div className={classes.specimen} aria-hidden="true">
					<span>ABC&nbsp;&nbsp;&nbsp;DEF</span>
					<span>GHIJK LMNOP</span>
					<span>QRSTUVWXYZ&amp;</span>
					<span>abcdefghijk</span>
					<span>lmnopqrst</span>
					<span>uvwxyz0</span>
					<span>12345</span>
					<span>678</span>
					<span>9</span>
				</div>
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
