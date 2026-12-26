// One insertion, deletion, substitution or adjacent transposition. Only
// suggest an unambiguous match; never resolve a misspelling as a request.
function close(a: string, b: string): boolean {
	if (a.length > b.length) {
		return close(b, a);
	}
	if (b.length - a.length > 1) {
		return false;
	}
	let i = 0;
	while (i < a.length && a[i] === b[i]) {
		i++;
	}
	if (a.length < b.length) {
		return a.slice(i) === b.slice(i + 1);
	}
	return (
		a.slice(i + 1) === b.slice(i + 1) ||
		(a[i] === b[i + 1] &&
			a[i + 1] === b[i] &&
			a.slice(i + 2) === b.slice(i + 2))
	);
}

export function suggestion(name: string, candidates: Iterable<string>) {
	let match: string | undefined;
	for (const candidate of candidates) {
		if (close(name, candidate)) {
			if (match !== undefined) {
				return;
			}
			match = candidate;
		}
	}
	return match;
}

export function unsupported(
	option: string,
	value: string,
	choices: string[],
): never {
	const available = [...new Set(choices)];
	const match = suggestion(value, available);
	const hint = match ? ` Did you mean "${match}"?` : '';
	throw new Error(
		`Unsupported ${option}: "${value}".${hint} Available: ${available.join(', ') || 'none'}.`,
	);
}
