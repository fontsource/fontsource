import { Button, TextInput } from '@mantine/core';
import { IconArrowRight, IconMail } from '@tabler/icons-react';
import { memo, useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';

import { SearchField } from '@/design-system/controls/SearchField';
import type { NewsletterIssue } from '@/newsletter/issues';
import type { SignupProgress, SignupResult } from '@/newsletter/signup';
import { formatCodepoint } from '@/utils/font-labels';
import { normalizeSearchValue } from '@/utils/search';
import classes from './NewsletterPage.module.css';

const stampFonts = [
	{ name: 'IBM Plex Sans', family: 'IBM Plex Sans Variable', weight: 600 },
	{ name: 'Source Code Pro', family: 'Source Code Pro Variable', weight: 600 },
	{ name: 'Fraunces', family: 'Stamp Fraunces', weight: 700 },
	{ name: 'Lobster', family: 'Stamp Lobster', weight: 400 },
	{ name: 'Abril Fatface', family: 'Stamp Abril Fatface', weight: 400 },
];

const stampKey = 'fontsource:newsletter-stamp';

function LetterStamp() {
	const id = useId();
	const offset = useRef(0);
	const [step, setStep] = useState(0);
	const [font, setFont] = useState(stampFonts[0]);
	const letter = String.fromCharCode(65 + (step % 26));

	useEffect(() => {
		try {
			const previous = sessionStorage.getItem(stampKey);
			offset.current =
				stampFonts.findIndex(({ name }) => name === previous) + 1;
		} catch {
			// Storage may be disabled. Start with IBM Plex Sans.
		}
	}, []);

	useEffect(() => {
		let current = true;

		async function showFont() {
			for (let skip = 0; skip < stampFonts.length; skip++) {
				const next =
					stampFonts[(offset.current + step + skip) % stampFonts.length];
				const faces = await document.fonts
					.load(`${next.weight} 100px "${next.family}"`, letter)
					.catch(() => []);
				if (!current) {
					return;
				}
				if (!faces.length) {
					continue;
				}

				offset.current += skip;
				setFont(next);
				try {
					sessionStorage.setItem(stampKey, next.name);
				} catch {
					// Only remembering the face across refreshes needs storage.
				}
				return;
			}
		}

		void showFont();
		return () => {
			current = false;
		};
	}, [step, letter]);

	const lower = letter.toLowerCase();

	return (
		<button
			className={classes.stamp}
			type="button"
			title="Show next font and letter"
			aria-label={`Show next font and letter. Currently ${letter}${lower} in ${font.name}.`}
			onClick={() => setStep((value) => value + 1)}
		>
			<svg viewBox="0 0 360 300" aria-hidden="true">
				<defs>
					<mask id={id}>
						<rect width="216" height="252" fill="white" />
						<rect
							width="216"
							height="252"
							fill="none"
							stroke="black"
							strokeWidth="8"
							strokeLinecap="round"
							strokeDasharray="0 12"
						/>
					</mask>
					<path
						id={`${id}-ring`}
						d="M -40 0 A 40 40 0 1 1 40 0 A 40 40 0 1 1 -40 0"
					/>
				</defs>
				<g className={classes.paper}>
					<rect
						width="216"
						height="252"
						mask={`url(#${id})`}
						fill="currentColor"
					/>
					<rect
						x="12"
						y="12"
						width="192"
						height="228"
						fill="none"
						stroke="var(--fs-surface)"
					/>
					<g fill="var(--fs-surface)" textAnchor="middle">
						<text
							x="108"
							y="40"
							fontSize="13"
							letterSpacing="2.5"
							fontWeight="600"
						>
							{font.name.toUpperCase()}
						</text>
						<path d="M12 56H204 M12 198H204" stroke="var(--fs-surface)" />
						<path
							d="M13 88H203 M13 107H203 M13 158H203"
							stroke="var(--fs-surface)"
							strokeDasharray="3 4"
							opacity=".5"
						/>
						<text
							x="108"
							y="158"
							fontSize={letter === 'W' ? 88 : 100}
							fontFamily={font.family}
							letterSpacing="-4"
							fontWeight={font.weight}
						>
							{letter}
							{lower}
						</text>
						<text
							x="108"
							y="224"
							fontSize="15"
							fontFamily="var(--mantine-font-family-monospace)"
						>
							{formatCodepoint(letter.charCodeAt(0))}{' '}
							{formatCodepoint(lower.charCodeAt(0))}
						</text>
					</g>
				</g>
				<g color="var(--fs-ink)" transform="translate(75 199) rotate(3)">
					<g stroke="currentColor" strokeWidth="2" fill="none">
						<circle r="60" />
						<circle r="34" />
						{[-10, 0, 10].map((y) => (
							<path
								key={y}
								transform={`translate(66 ${y})`}
								d="M0 0q16 -9 32 0t32 0t32 0t32 0"
							/>
						))}
					</g>
					<text
						fill="currentColor"
						fontSize="14"
						fontWeight="600"
						letterSpacing="2.4"
					>
						<textPath href={`#${id}-ring`} textLength="251">
							FONTSOURCE · DIGEST ·{' '}
						</textPath>
					</text>
					<IconMail x="-20" y="-20" size="40" stroke={1.5} />
				</g>
			</svg>
		</button>
	);
}

const feedback = {
	checking: 'Verifying your request…',
	interactive: 'Complete the check below to subscribe.',
	sending: 'Requesting your confirmation email…',
	invalid: 'Use an address like you@example.com.',
	requested:
		'Check your inbox for a confirmation link. If you’ve already confirmed, you’re all set.',
	verification: 'Verification failed. Try subscribing again.',
	limited: 'Too many attempts. Wait a minute and try again.',
	failed:
		'We couldn’t request a confirmation email. Please try again in a few minutes.',
};

type Subscribe = (
	email: string,
	container: HTMLElement,
	signal: AbortSignal,
	progress: (state: SignupProgress) => void,
) => Promise<SignupResult>;

interface SignupFormProps {
	onSubscribe: Subscribe;
	onEmailInput?: () => void;
}

function SignupForm({ onSubscribe, onEmailInput }: SignupFormProps) {
	const [state, setState] = useState<'idle' | SignupProgress | SignupResult>(
		'idle',
	);
	const pending =
		state === 'checking' || state === 'interactive' || state === 'sending';
	const requested = state === 'requested';
	const input = useRef<HTMLInputElement>(null);
	const challenge = useRef<HTMLDivElement>(null);
	const attempt = useRef<AbortController | null>(null);
	const hint = useId();

	useEffect(() => () => attempt.current?.abort(), []);

	return (
		<form
			className={classes.signup}
			data-interactive={state === 'interactive' || undefined}
			method="post"
			onSubmit={async (event) => {
				event.preventDefault();
				if (requested) {
					setState('idle');
					input.current?.select();
					return;
				}
				if (pending || !input.current || !challenge.current) {
					return;
				}
				setState('checking');
				const controller = new AbortController();
				attempt.current = controller;
				const timeout = window.setTimeout(() => controller.abort(), 120000);
				try {
					setState(
						await onSubscribe(
							input.current.value,
							challenge.current,
							controller.signal,
							setState,
						),
					);
				} catch {
					setState('failed');
				} finally {
					window.clearTimeout(timeout);
				}
			}}
		>
			<div className={classes.row}>
				<TextInput
					ref={input}
					label="Email address"
					type="email"
					autoComplete="email"
					placeholder="you@example.com"
					spellCheck={false}
					size="md"
					required
					maxLength={254}
					withAsterisk={false}
					readOnly={requested || pending}
					attributes={{ input: { 'aria-describedby': hint } }}
					error={state === 'invalid'}
					onInvalid={(event) => {
						event.preventDefault();
						setState('invalid');
						input.current?.focus();
					}}
					onChange={(event) => {
						if (event.currentTarget.value) {
							onEmailInput?.();
						}
						setState('idle');
					}}
					classNames={{ root: classes.field, input: classes.input }}
				/>
				<Button
					type="submit"
					size="md"
					loading={pending && state !== 'interactive'}
					disabled={pending}
					rightSection={!requested && <IconArrowRight aria-hidden size={18} />}
				>
					{requested ? 'Change email' : 'Subscribe'}
				</Button>
			</div>
			<p id={hint} className={classes.hint} role="status">
				{state === 'idle' ? (
					<Link to="/privacy#newsletter">How we use your email address</Link>
				) : pending || requested ? (
					feedback[state]
				) : (
					<span>{feedback[state]}</span>
				)}
			</p>
			<div className={classes.challenge} ref={challenge} />
		</form>
	);
}

type IssueSummary = Omit<NewsletterIssue, 'body'>;

interface NewsletterPageProps {
	issues: IssueSummary[];
}

const IssueRow = memo(function IssueRow({ issue }: { issue: IssueSummary }) {
	return (
		<li>
			<Link to={`/newsletter/${issue.number}`}>
				<span className={classes.number}>#{issue.number}</span>
				<span className={classes.title}>{issue.title}</span>
				<time dateTime={issue.date}>{issue.dateLabel}</time>
			</Link>
		</li>
	);
});

// Restore the last filter on Back without sending search terms to the server.
let previousSearch: { key: string; query: string } | undefined;

function IssueArchive({ issues }: NewsletterPageProps) {
	const { key } = useLocation();
	const [query, setQuery] = useState(() =>
		previousSearch?.key === key ? previousSearch.query : '',
	);
	useEffect(() => {
		previousSearch = { key, query };
	}, [key, query]);

	const term = normalizeSearchValue(query);
	const matches = term
		? issues.filter(
				({ number, title }) =>
					normalizeSearchValue(title).includes(term) ||
					term === String(number) ||
					term === `#${number}`,
			)
		: issues;

	// Keep the archive's newest-first order, including across year boundaries.
	const byYear = new Map<string, typeof issues>();
	for (const issue of matches) {
		const year = issue.date.slice(0, 4);
		const group = byYear.get(year);
		if (group) {
			group.push(issue);
		} else {
			byYear.set(year, [issue]);
		}
	}

	return (
		<section className={classes.archive} id="archive">
			<header>
				<h2>Issue archive</h2>
				<SearchField
					label="Search issues by title or number"
					placeholder="Search by title or number"
					value={query}
					onChange={setQuery}
					className={classes.search}
				/>
				{byYear.size > 0 && (
					<nav aria-label="Jump to year">
						{Array.from(byYear.keys(), (year) => (
							<a key={year} href={`#year-${year}`}>
								{year}
							</a>
						))}
					</nav>
				)}
			</header>
			<p role="status">
				{term &&
					(matches.length
						? `${matches.length} matching ${matches.length === 1 ? 'issue' : 'issues'}`
						: 'No issues found. Try another title or issue number.')}
			</p>
			{Array.from(byYear, ([year, entries]) => (
				<div key={year}>
					<h3 id={`year-${year}`}>{year}</h3>
					<ol reversed start={entries[0].number}>
						{entries.map((issue) => (
							<IssueRow key={issue.number} issue={issue} />
						))}
					</ol>
				</div>
			))}
		</section>
	);
}

export function NewsletterPage({
	issues,
	...signup
}: NewsletterPageProps & SignupFormProps) {
	return (
		<div className={classes.page}>
			<header className={classes.intro}>
				<h1>Fontsource Digest</h1>
				<LetterStamp />
				<p className={classes.lead}>
					A typography newsletter for designers and developers. Every other
					Thursday, we round up open-source fonts, tools worth trying, and our
					favorite reads on type design, typesetting, and the web.
				</p>
				<SignupForm {...signup} />
			</header>

			{issues.length > 0 && <IssueArchive issues={issues} />}
		</div>
	);
}
