// One insertion, deletion, substitution or adjacent transposition. Only
// suggest an unambiguous match; never resolve a misspelling as a request.
function close(left: string, right: string): boolean {
	const [a, b] = left.length <= right.length ? [left, right] : [right, left];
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
	prefix = '',
): never {
	const available = [...new Set(choices)];
	const match = !/^\d+$/.test(value) && suggestion(value, available);
	const hint = match ? ` Did you mean "${match}"?` : '';
	const list =
		available.length <= 8
			? ` Available: ${available.join(', ') || 'none'}.`
			: '';
	throw new Error(`${prefix}Unsupported ${option}: "${value}".${hint}${list}`);
}
