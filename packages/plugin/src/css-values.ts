import {
	type CssNode,
	ident,
	lexer,
	parse,
	tokenize,
	tokenTypes,
	type Value,
	walk,
} from 'css-tree';
import type { Declaration } from 'postcss';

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

// Keep source offsets for editing, but use decoded CSS identifiers for lookup.
// Custom properties may contain arbitrary token streams, not just CSS values.
function parseValue(value: string) {
	try {
		const node = parse(value, {
			context: 'value',
			positions: true,
			parseCustomProperty: true,
		});
		if (node.type === 'Value') {
			return node;
		}
	} catch (error) {
		if (!(error instanceof SyntaxError)) {
			throw error;
		}
	}
	return undefined;
}

function variable(node: CssNode) {
	if (node.type === 'Function' && node.name.toLowerCase() === 'var') {
		const name = node.children.first;
		if (name?.type === 'Identifier') {
			return ident.decode(name.name);
		}
	}
	return undefined;
}

// Most theme values are dimensions, colors or references to other tokens.
// A literal family, even inside a shorthand or var() default, needs a name.
export function mayContainFamily(value: string) {
	let found = false;
	tokenize(value, (type, start) => {
		if (
			type === tokenTypes.String ||
			(type === tokenTypes.Ident && !value.startsWith('--', start))
		) {
			found = true;
		}
	});
	return found;
}

export function collectVariables(value: string, names: Set<string>) {
	if (!value.includes('--') && !value.includes('\\')) {
		return;
	}
	// Tokenize rather than parsing every non-font declaration. This also
	// handles var() in otherwise opaque streams of custom-property tokens.
	tokenize(value, (type, start, end) => {
		if (type === tokenTypes.Ident) {
			const name = ident.decode(value.slice(start, end));
			if (name.startsWith('--')) {
				names.add(name);
			}
		}
	});
}

function familyStart(
	source: string,
	value: Value,
	tokens: CssNode[],
	dynamic: boolean,
	definitions: Context['definitions'],
) {
	if (tokens.length < 2) {
		return tokens.length;
	}
	if (!dynamic) {
		const match = lexer.matchProperty('font', value);
		const index = match.matched
			? tokens.findIndex(
					(n) =>
						match.isType(n, 'family-name') || match.isType(n, 'generic-family'),
				)
			: -1;
		return index < 0 ? tokens.length : index;
	}
	// CSS Tree can't match a shorthand containing var(). A slash fixes the
	// boundary; otherwise prefer a literal size over a calculated weight.
	const slash = tokens.findIndex(
		(n) => n.type === 'Operator' && n.value === '/',
	);
	if (slash >= 0) {
		const size = tokens[slash - 1];
		if (
			size?.type === 'Dimension' &&
			!lexer.matchProperty('font-size', size).matched
		) {
			return tokens.length;
		}
		return slash + 2;
	}
	const literal = tokens.findIndex(
		(n) => n.type !== 'Function' && lexer.matchProperty('font-size', n).matched,
	);
	if (literal >= 0) {
		// A previous variable may already supply the size. In that case
		// "Medium Abel" is one name, not a request for Abel.
		if (
			tokens[literal].type === 'Identifier' &&
			tokens.slice(0, literal).some(variable)
		) {
			return tokens.length;
		}
		return literal + 1;
	}
	const size = tokens.findLastIndex(
		(n, i) =>
			i + 1 < tokens.length &&
			n.type === 'Function' &&
			/^(?:var|calc|clamp|min|max)$/i.test(n.name),
	);
	if (
		size < 0 ||
		(size + 2 < tokens.length &&
			settingsBeforeTail(source, tokens, size + 1, definitions))
	) {
		return undefined;
	}
	return size + 1;
}

function firstEntry(value: Value) {
	const tokens = value.children.toArray();
	const comma = tokens.findIndex(
		(n) => n.type === 'Operator' && n.value === ',',
	);
	return comma < 0 ? tokens : tokens.slice(0, comma);
}

// Between two variables the size can belong to either one.
export type Grammar = 'font' | 'tail' | 'family';

interface Context {
	shared?: Set<string>;
	reference?: (name: string, grammar: Grammar) => void;
	prefixes?: Set<string>;
	definitions?: Map<string, Declaration[]>;
}

// References and settings accumulate in sets. Parse each distinct value
// once within its grammar and context, never across graphs or edits.
export function familyReader(grammar: Grammar, context: Context = {}) {
	const seen = new Map<string, ReturnType<typeof primary>>();
	return (source: string) => {
		if (!seen.has(source)) {
			seen.set(source, primary(source, grammar, context));
		}
		return seen.get(source);
	};
}

function literalSize(node: CssNode | undefined) {
	return node?.type === 'Dimension' || node?.type === 'Percentage';
}

// "var(--style) condensed var(--rest)" needs a size in --rest, but
// "var(--size) Condensed var(--name)" can be a composite family.
// Check the settings with CSS Tree before following the trailing shorthand.
function settingsBeforeTail(
	source: string,
	nodes: CssNode[],
	start: number,
	definitions: Context['definitions'],
) {
	const name = variable(nodes[start - 1]);
	const last = nodes.at(-1);
	if (!name || !last || !variable(last)) {
		return false;
	}
	const middle = source.slice(
		nodes[start].loc?.start.offset,
		last.loc?.start.offset,
	);
	const valid = (prefix: string) =>
		!!lexer.matchProperty('font', `${prefix} ${middle} 1rem serif`).matched;
	// Vite defers edits before all definitions are available. Only graph
	// discovery can activate the resulting fallback binding.
	if (!definitions) {
		return valid('');
	}
	const values = new Set(definitions.get(name)?.map((decl) => decl.value));
	let resolved = false;
	for (const value of values) {
		const tokens = parseValue(value)?.children;
		const alias =
			tokens?.first && tokens.first === tokens.last && variable(tokens.first);
		if (alias) {
			for (const decl of definitions.get(alias) ?? []) {
				values.add(decl.value);
			}
		} else if (valid(value)) {
			resolved = true;
		} else {
			return false;
		}
	}
	return resolved;
}

// Peel off only settings that precede the family. Two adjacent variables
// can split the shorthand before or after its size.
function primaryEntry(
	source: string,
	value: Value,
	grammar: Grammar,
	dynamic: boolean,
	{ prefixes, definitions }: Context,
): { nodes: CssNode[]; grammar: Grammar } {
	const nodes = firstEntry(value);
	const last = nodes.at(-1);
	if (!last || grammar === 'family' || (nodes.length === 1 && variable(last))) {
		return { nodes, grammar };
	}
	// Never split a potential family name such as "Medium Abel".
	if (grammar === 'tail' && !literalSize(nodes[0])) {
		return { nodes, grammar: 'family' };
	}
	const start = familyStart(source, value, nodes, dynamic, definitions);
	let end = Math.min(start ?? nodes.length, nodes.length - 1);
	// A literal size cannot contribute axes or features.
	if (literalSize(nodes[end - 1])) {
		end--;
	}
	if (prefixes && end > 0) {
		prefixes.add(
			source.slice(nodes[0].loc?.start.offset, nodes[end - 1].loc?.end.offset),
		);
	}
	if (start === undefined) {
		return { nodes: variable(last) ? [last] : [], grammar: 'font' };
	}
	const tail =
		start === nodes.length - 1 && variable(nodes[start - 1]) && variable(last);
	return { nodes: nodes.slice(start), grammar: tail ? 'tail' : 'family' };
}

// Follow var() defaults in the same context, never a later stack entry.
function primary(source: string, initial: Grammar, context: Context) {
	const { shared, reference } = context;
	let grammar = initial;
	const dynamic = /var\(/i.test(source);
	let value = parseValue(source);
	while (value) {
		const entry = primaryEntry(source, value, grammar, dynamic, context);
		const nodes = entry.nodes;
		grammar = entry.grammar;
		const first = nodes[0];
		// Only an entire primary family or shorthand can safely expand into
		// a comma-separated stack. Protect fragments and secondary uses.
		if (shared && dynamic) {
			const whole = nodes.length === 1 && first && variable(first);
			for (const node of value.children) {
				if (whole && node === first) {
					continue;
				}
				walk(node, (child) => {
					const name = variable(child);
					if (name) {
						shared.add(name);
					}
				});
			}
		}
		if (!first) {
			return;
		}
		if (nodes.length === 1 && first.type === 'Function') {
			const ref = variable(first);
			if (!ref) {
				return;
			}
			reference?.(ref, grammar);
			const fallback = first.children.last;
			value = fallback?.type === 'Value' ? fallback : undefined;
			continue;
		}
		return literalFamily(nodes);
	}
	return undefined;
}

function literalFamily(nodes: CssNode[]) {
	const first = nodes[0];
	const start = first.loc?.start.offset;
	const end = nodes[nodes.length - 1].loc?.end.offset;
	if (start === undefined || end === undefined) {
		return;
	}
	if (nodes.length === 1 && first.type === 'String') {
		return { label: first.value, start, end };
	}
	const words: string[] = [];
	for (const n of nodes) {
		if (n.type !== 'Identifier') {
			return;
		}
		words.push(ident.decode(n.name));
	}
	return { label: words.join(' '), start, end };
}

function keywordSettings(
	prop: string,
	keyword: string,
	axes: Set<string>,
	features: Set<string>,
) {
	if (
		prop === 'font' &&
		/^(?:(?:ultra|extra|semi)-)?(?:expanded|condensed)$/.test(keyword)
	) {
		axes.add('wdth');
	}
	if ((prop === 'font-style' || prop === 'font') && keyword === 'oblique') {
		axes.add('slnt');
	}
	if (prop === 'font-optical-sizing' && keyword === 'auto') {
		axes.add('opsz');
	}
	for (const tag of variants.get(keyword)?.split(' ') ?? []) {
		features.add(tag);
	}
}

// Retention is additive. A feature utility can apply to inherited text
// from any module. A Set also breaks cycles in referenced CSS properties.
export function settings(
	prop: string,
	values: Set<string>,
	variables: Map<string, Declaration[]>,
	axes: Set<string>,
	features: Set<string>,
) {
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
	for (const value of values) {
		const ast = parseValue(value);
		if (!ast) {
			continue;
		}
		walk(ast, (node) => {
			const ref = variable(node);
			if (ref) {
				for (const def of variables.get(ref) ?? []) {
					values.add(def.value);
				}
			}
			if (node.type === 'String' && node.value.length === 4) {
				if (prop === 'font-feature-settings') {
					features.add(node.value);
				} else if (prop === 'font-variation-settings') {
					axes.add(node.value);
				}
			}
			if (node.type === 'Identifier') {
				keywordSettings(
					prop,
					ident.decode(node.name).toLowerCase(),
					axes,
					features,
				);
			}
		});
	}
}
