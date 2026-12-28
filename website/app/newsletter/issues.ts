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
const published: PublishedIssue[] = [];

export const issues = published.map((issue) => ({
	...issue,
	dateLabel: issueDateFormat.format(new Date(issue.date)),
}));

export type NewsletterIssue = (typeof issues)[number];

export const archive = issues.map(({ body, ...summary }) => summary);
