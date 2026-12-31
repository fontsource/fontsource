import { Link } from 'react-router';

import classes from '@/styles/browse.module.css';
import type { DirectoryEntry } from '@/utils/discovery';

// Frequent search destinations. Never advertise a page below the publication threshold.
const popularLanguages = [
	'arabic',
	'japanese',
	'chinese-traditional',
	'gujarati',
	'hebrew',
	'cyrillic',
];

// Short ranges keep the index usable on a phone without breaking the grid for every letter.
const ranges = ['A–B', 'C–D', 'E–G', 'H–K', 'L–N', 'O–R', 'S–T', 'U–Z'];

const Directory = ({
	pages,
	popular,
}: {
	pages: DirectoryEntry[];
	popular?: boolean;
}) => (
	<ul className={classes.directory}>
		{pages.map((page) => (
			<li key={page.path}>
				<Link
					to={page.path}
					prefetch={popular ? 'intent' : 'none'}
					className={classes.link}
				>
					<span>{page.label}</span>
					<span className={classes.count}>
						{page.count.toLocaleString('en-US')}
						<span className={classes.srOnly}> families</span>
					</span>
				</Link>
			</li>
		))}
	</ul>
);

export function LanguageDirectory({
	pages,
	filtered,
}: {
	pages: DirectoryEntry[];
	filtered: boolean;
}) {
	if (!pages.length) {
		return null;
	}
	const groups = filtered
		? []
		: ranges
				.map((range) => ({
					range,
					entries: pages.filter(
						({ label }) => label[0] >= range[0] && label[0] <= range[2],
					),
				}))
				.filter((group) => group.entries.length > 0);
	const popular = popularLanguages.flatMap((slug) =>
		pages.filter((page) => page.path === `/languages/${slug}`),
	);
	return (
		<section id="languages" className={classes.section}>
			<div className={classes.sectionHeading}>
				<h2>Languages &amp; scripts</h2>
				<p>Find the writing systems your project needs.</p>
				{!filtered && (
					<nav className={classes.alphabet} aria-label="Languages by initial">
						{groups.map(({ range }) => (
							<a key={range} href={`#languages-${range[0]}`}>
								{range}
							</a>
						))}
					</nav>
				)}
			</div>
			{filtered ? (
				<Directory pages={pages} />
			) : (
				<div>
					{popular.length > 0 && (
						<div className={classes.languageGroup}>
							<h3>Popular languages</h3>
							<Directory pages={popular} popular />
						</div>
					)}
					{groups.map(({ range, entries }) => (
						<div className={classes.languageGroup} key={range}>
							<h3 id={`languages-${range[0]}`} tabIndex={-1}>
								{range}
							</h3>
							<Directory pages={entries} />
						</div>
					))}
				</div>
			)}
		</section>
	);
}
