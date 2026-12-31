import { Link } from 'react-router';

import { DisclosureSummary } from '@/design-system/controls/DisclosureSummary';
import type { FontToolPreset } from './model';
import classes from './ToolHelp.module.css';

function ConverterHelp() {
	return (
		<>
			<h2>How to convert TTF to WOFF2</h2>
			<p>
				Choose a TTF or OTF file and select <strong>Convert to WOFF2</strong>.
				Download the new font, or convert several files at once and download
				them as a ZIP.
			</p>
			<details>
				<DisclosureSummary>Should I use WOFF or WOFF2?</DisclosureSummary>
				<p>
					Use WOFF2 for most websites. It usually makes a smaller file than WOFF
					without removing any characters. Select both formats if you also need
					WOFF for older browsers.
				</p>
			</details>
			<details>
				<DisclosureSummary>
					Can I convert WOFF or WOFF2 to TTF?
				</DisclosureSummary>
				<p>
					Yes, if the font uses TrueType outlines. Choose TTF as the output
					format. This converter can’t turn CFF outlines into TrueType or
					restore characters missing from the original file.
				</p>
			</details>
		</>
	);
}

function OptimizerHelp() {
	return (
		<>
			<h2>How to make a smaller web font</h2>
			<p>
				Open a font and choose which characters to keep. Leave{' '}
				<strong>Include CSS</strong> checked, then select{' '}
				<strong>Create webfont</strong>. Choose <strong>Download ZIP</strong> to
				save your WOFF2 file and matching <code>@font-face</code> rules.
			</p>
			<details>
				<DisclosureSummary>Which characters should I keep?</DisclosureSummary>
				<p>
					For a logo, type the exact wording in the preview, then choose{' '}
					<strong>Text</strong>. For an article, choose{' '}
					<strong>Languages</strong> and select the character sets you need.
					Subsetting removes other characters, so choose <strong>All</strong> if
					visitors can enter their own text.
				</p>
			</details>
		</>
	);
}

export function ToolHelp({ preset }: { preset?: FontToolPreset }) {
	return (
		<section className={classes.help}>
			{preset === 'converter' ? (
				<ConverterHelp />
			) : preset === 'optimizer' ? (
				<OptimizerHelp />
			) : (
				<>
					<h2>How to preview a font without installing it</h2>
					<p>
						Open a TTF, OTF, WOFF or WOFF2 file and type your own text in the
						preview. Adjust the size to see how it reads, or open{' '}
						<strong>Glyphs</strong> to check for a particular character.
					</p>
					<p>
						To compare fonts, open several files and switch between them using
						the menu above the preview.
					</p>
				</>
			)}
			{preset && (
				<details>
					<DisclosureSummary>
						Can I use the font on my website?
					</DisclosureSummary>
					<p>
						Check the font’s license for permission to modify it and embed it on
						the web. A desktop license alone may not cover either use.
					</p>
				</details>
			)}
			<nav aria-label="Other font tools">
				{preset && <Link to="/tools">Font viewer</Link>}
				{preset !== 'converter' && (
					<Link to="/tools/converter">Font converter</Link>
				)}
				{preset !== 'optimizer' && (
					<Link to="/tools/optimizer">Webfont optimizer</Link>
				)}
			</nav>
		</section>
	);
}
