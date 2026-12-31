import issue1 from './issue-1.md?raw';
import issue2 from './issue-2.md?raw';
import issue3 from './issue-3.md?raw';
import issue4 from './issue-4.md?raw';

export const issueDateFormat = new Intl.DateTimeFormat('en', {
	dateStyle: 'medium',
	timeZone: 'UTC',
});

interface PublishedIssue {
	number: number;
	date: string;
	title: string;
	body: string;
}

// Add published issues newest first, importing each Markdown body with ?raw.
// Keep issue numbers stable: they're also the public URLs.
const published: PublishedIssue[] = [
	{
		number: 4,
		date: '2026-12-31',
		title: 'A font that runs Lua',
		body: issue4,
	},
	{
		number: 3,
		date: '2026-12-17',
		title: 'Evolving a Coding Font for Astigmatism',
		body: issue3,
	},
	{
		number: 2,
		date: '2026-12-03',
		title: 'How Denzel Washington helped simplify the Malcolm X poster',
		body: issue2,
	},
	{
		number: 1,
		date: '2026-11-19',
		title: 'Turning the Jamaican flag into an alphabet',
		body: issue1,
	},
];

export const issues = published.map((issue) => ({
	...issue,
	dateLabel: issueDateFormat.format(new Date(issue.date)),
}));

export type NewsletterIssue = (typeof issues)[number];

export const archive = issues.map(({ body, ...summary }) => summary);
