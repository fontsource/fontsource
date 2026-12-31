import { Link } from 'react-router';

import classes from '@/styles/browse.module.css';
import { indexPath } from './font-index';

export const indexHeading = (letter: string) =>
	letter === 'other'
		? 'Fonts starting with numbers and other characters'
		: `Fonts starting with ${letter.toUpperCase()}`;

export function FontIndex({
	letter,
	letters,
	fonts,
	sponsor,
}: {
	sponsor?: React.ReactNode;
	letter: string;
	letters: string[];
	fonts: { id: string; name: string }[];
}) {
	return (
		<>
			<header className={classes.header}>
				<div>
					<h1>{indexHeading(letter)}</h1>
					<p>
						Find a family by name or <Link to="/browse">browse by style</Link>.
					</p>
				</div>
				{sponsor}
			</header>
			<div className={classes.content}>
				<nav aria-label="Fonts by initial" className={classes.fontInitials}>
					{letters.map((key) => (
						<Link
							key={key}
							to={indexPath(key)}
							aria-current={key === letter ? 'page' : undefined}
						>
							{key === 'other' ? 'Other' : key.toUpperCase()}
						</Link>
					))}
				</nav>
				<ul className={classes.directory}>
					{fonts.map(({ id, name }) => (
						<li key={id}>
							<Link
								to={`/fonts/${id}`}
								className={classes.link}
								state={{ fontResults: indexPath(letter) }}
							>
								<span>{name}</span>
							</Link>
						</li>
					))}
				</ul>
			</div>
		</>
	);
}
