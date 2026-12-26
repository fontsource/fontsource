import type { Declaration } from 'postcss';
import valueParser, { type Node } from 'postcss-value-parser';

const variants = new Map(
	Object.entries({
		'slashed-zero': 'zero',
		'oldstyle-nums': 'onum',
		'lining-nums': 'lnum',
		'tabular-nums': 'tnum',
		'proportional-nums': 'pnum',
		'small-caps': 'smcp',
		'all-small-caps': 'smcp c2sc',
		'petite-caps': 'pcap',
		'all-petite-caps': 'pcap c2pc',
		unicase: 'unic',
		'titling-caps': 'titl',
		ordinal: 'ordn',
		'diagonal-fractions': 'frac',
		'stacked-fractions': 'afrc',
		'discretionary-ligatures': 'dlig',
		'historical-ligatures': 'hlig',
		'historical-forms': 'hist',
		sub: 'subs',
		super: 'sups',
		'full-width': 'fwid',
		'proportional-width': 'pwid',
		ruby: 'ruby',
		jis78: 'jp78',
		jis83: 'jp83',
		jis90: 'jp90',
		jis04: 'jp04',
		simplified: 'smpl',
		traditional: 'trad',
	}),
);

const size =
	/^(?:0|[\d.]+(?:px|pt|%|r?(?:em|ch|ex|ic|lh|cap)|cm|mm|in|pc|q|(?:[dls]?v|cq)(?:w|h|i|b|min|max))|(?:xx?-)?(?:small|large)|medium|smaller|larger)$/i;
function familyStart(tokens: Node[]) {
	let i = tokens.findIndex((n) =>
		n.type === 'word'
			? size.test(n.value)
			: n.type === 'function' && /^(?:calc|clamp|min|max)$/i.test(n.value),
	);
	// A variable can supply the size (and a second one the line height).
	// Prefer a literal size so a variable weight isn't mistaken for one.
	if (i < 0) {
		i = tokens.findLastIndex(
			(n, index) =>
				n.type === 'function' &&
				n.value.toLowerCase() === 'var' &&
				tokens[index - 1]?.value !== '/' &&
				index + 1 < tokens.length,
		);
	}
	return i < 0 ? tokens.length : i + (tokens[i + 1]?.value === '/' ? 3 : 1);
}

const significant = (node: Node) =>
	node.type !== 'space' && node.type !== 'comment';
const comma = (node: Node) => node.type === 'div' && node.value === ',';
function firstEntry(nodes: Node[]) {
	const end = nodes.findIndex(comma);
	return (end < 0 ? nodes : nodes.slice(0, end)).filter(significant);
}

function variable(node: Node) {
	return node.type === 'function' && node.value.toLowerCase() === 'var'
		? node.nodes.find((n) => n.type === 'word')?.value
		: undefined;
}

// Only a primary family opts into downloads. Nested var() defaults can
// also be primary, but subsequent entries in a system stack cannot.
export function primary(
	decl: Declaration,
	axes: Set<string>,
	reference: (name: string) => void,
) {
	let nodes = firstEntry(valueParser(decl.value).nodes);
	if (decl.prop.toLowerCase() === 'font') {
		const start = familyStart(nodes);
		for (const token of nodes.slice(0, start)) {
			if (token.value.toLowerCase() === 'oblique') {
				axes.add('slnt');
			}
			if (/(?:expanded|condensed)$/i.test(token.value)) {
				axes.add('wdth');
			}
		}
		nodes = nodes.slice(start);
	}
	// A token such as var(--prefix) Sans is not itself a family name.
	while (nodes.length === 1 && nodes[0].type === 'function') {
		const ref = variable(nodes[0]);
		if (!ref) {
			return;
		}
		reference(ref);
		const args = nodes[0].nodes;
		const index = args.findIndex(comma);
		if (index < 0) {
			return;
		}
		nodes = firstEntry(args.slice(index + 1));
	}
	if (
		!nodes.length ||
		nodes.some((t) => t.type !== 'word' && t.type !== 'string')
	) {
		return;
	}
	return {
		label: nodes.map((t) => t.value).join(' '),
		decl,
		start: nodes[0].sourceIndex,
		end: nodes[nodes.length - 1].sourceEndIndex,
	};
}

// Retention is additive. A feature utility can apply to inherited text
// from any module. A Set also breaks cycles in referenced CSS properties.
export function settings(
	decl: Declaration,
	variables: Map<string, Declaration[]>,
	axes: Set<string>,
	features: Set<string>,
) {
	const prop = decl.prop.toLowerCase();
	if (prop === 'font-stretch' || prop === 'font-width') {
		axes.add('wdth');
	}
	if (
		!/^(?:font|font-variant(?:-.*)?|font-feature-settings|font-variation-settings|font-style|font-optical-sizing)$/.test(
			prop,
		)
	) {
		return;
	}
	const values = new Set([decl.value]);
	for (const value of values) {
		valueParser(value).walk((node) => {
			const ref = variable(node);
			if (ref) {
				for (const def of variables.get(ref) ?? []) {
					values.add(def.value);
				}
			}
			if (node.type === 'string' && node.value.length === 4) {
				if (prop === 'font-feature-settings') {
					features.add(node.value);
				}
				if (prop === 'font-variation-settings') {
					axes.add(node.value);
				}
			}
			if (node.type === 'word') {
				const keyword = node.value.toLowerCase();
				if (prop === 'font-style' && keyword === 'oblique') {
					axes.add('slnt');
				}
				if (prop === 'font-optical-sizing' && keyword === 'auto') {
					axes.add('opsz');
				}
				for (const tag of variants.get(keyword)?.split(' ') ?? []) {
					features.add(tag);
				}
			}
		});
	}
}
