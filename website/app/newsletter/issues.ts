import fraunces from './fraunces.md?raw';
import inter from './inter.md?raw';
import recursive from './recursive.md?raw';

export const issueDateFormat = new Intl.DateTimeFormat('en', {
	dateStyle: 'medium',
	timeZone: 'UTC',
});

// Newest first. Keep issue numbers stable: they're also the public URLs.
export const issues = [
	{
		number: 3,
		date: '2026-12-22',
		title: 'One slider takes Recursive from prose to code',
		body: recursive,
	},
	{
		number: 2,
		date: '2026-12-08',
		title: 'Why Fraunces tightens up in headlines',
		body: fraunces,
	},
	{
		number: 1,
		date: '2026-11-24',
		title: 'The CSS fix for a jumpy timer',
		body: inter,
	},
].map((issue) => ({
	...issue,
	dateLabel: issueDateFormat.format(new Date(issue.date)),
}));

export type NewsletterIssue = (typeof issues)[number];

export const archive = issues.map(({ body, ...summary }) => summary);
