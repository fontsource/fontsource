import { sampleKey } from '@fontsource-utils/formats/pairings';

// Only a matching registry ID crosses the Worker boundary, never the header.
export function preferredSample(
	header: string | null,
	languages: readonly string[],
) {
	if (!header) {
		return;
	}
	const choices = header
		.split(',')
		.map((part) => {
			const [tag, q = '1'] = part.trim().split(/\s*;\s*q=/i);
			return { tag, quality: Number(q) };
		})
		.filter(({ quality }) => quality > 0 && quality <= 1)
		.sort((a, b) => b.quality - a.quality);
	for (const { tag } of choices) {
		try {
			const locale = new Intl.Locale(tag);
			const id = `${locale.language}_${locale.maximize().script}`;
			if (languages.includes(id)) {
				return sampleKey(id);
			}
		} catch {
			// Wildcards and invalid ranges don't identify a specific sample.
		}
	}
	return undefined;
}
