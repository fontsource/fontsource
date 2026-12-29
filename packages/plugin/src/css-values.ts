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

function familyStart(value: Value, tokens: CssNode[], dynamic: boolean) {
	if (tokens.length < 2) {
		return tokens.length;
	}
	if (!dynamic) {
		const match = lexer.matchProperty('font', value);
		const index = match.matched
			? tokens.findIndex((n) => match.isType(n, 'family-name'))
			: -1;
		return index < 0 ? tokens.length : index;
	}
	// CSS Tree can't match a shorthand containing var(). A slash fixes the
	// boundary; otherwise prefer a literal size over a calculated weight.
	const slash = tokens.findIndex(
		(n) => n.type === 'Operator' && n.value === '/',
	);
	if (slash >= 0) {
		return slash + 2;
	}
	const literal = tokens.findIndex(
		(n) => n.type !== 'Function' && lexer.matchProperty('font-size', n).matched,
	);
	if (literal >= 0) {
		return literal + 1;
	}
	const size = tokens.findLastIndex(
		(n, i) =>
			i + 1 < tokens.length &&
			n.type === 'Function' &&
			/^(?:var|calc|clamp|min|max)$/i.test(n.name),
	);
	return size < 0 ? tokens.length : size + 1;
}

function firstEntry(value: Value) {
	const tokens = value.children.toArray();
	const comma = tokens.findIndex(
		(n) => n.type === 'Operator' && n.value === ',',
	);
	return comma < 0 ? tokens : tokens.slice(0, comma);
}

// A var() may supply a whole shorthand or just its family. Follow its
// references and defaults in the same context, never a later stack entry.
export function primary(
	decl: Declaration,
	isShorthand: boolean,
	axes: Set<string>,
	reference?: (name: string, shorthand: boolean) => void,
) {
	let shorthand = isShorthand;
	let value = parseValue(decl.value);
	while (value) {
		let nodes = firstEntry(value);
		if (shorthand && !(nodes.length === 1 && variable(nodes[0]))) {
			const start = familyStart(value, nodes, /var\(/i.test(decl.value));
			for (const node of nodes.slice(0, start)) {
				if (node.type !== 'Identifier') {
					continue;
				}
				if (node.name.toLowerCase() === 'oblique') {
					axes.add('slnt');
				}
				if (/(?:expanded|condensed)$/i.test(node.name)) {
					axes.add('wdth');
				}
			}
			nodes = nodes.slice(start);
			shorthand = false;
		}
		const first = nodes[0];
		if (!first) {
			return;
		}
		if (nodes.length === 1 && first.type === 'Function') {
			const ref = variable(first);
			if (!ref) {
				return;
			}
			reference?.(ref, shorthand);
			const fallback = first.children.last;
			value = fallback?.type === 'Value' ? fallback : undefined;
			continue;
		}
		return literalFamily(nodes, decl);
	}
	return undefined;
}

function literalFamily(nodes: CssNode[], decl: Declaration) {
	const first = nodes[0];
	const start = first.loc?.start.offset;
	const end = nodes[nodes.length - 1].loc?.end.offset;
	if (start === undefined || end === undefined) {
		return;
	}
	if (nodes.length === 1 && first.type === 'String') {
		return { label: first.value, decl, start, end };
	}
	const words: string[] = [];
	for (const n of nodes) {
		if (n.type !== 'Identifier') {
			return;
		}
		words.push(ident.decode(n.name));
	}
	return { label: words.join(' '), decl, start, end };
}

// Retention is additive. A feature utility can apply to inherited text
// from any module. A Set also breaks cycles in referenced CSS properties.
export function settings(
	prop: string,
	declarations: Declaration[],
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
	const values = new Set(declarations.map((decl) => decl.value));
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
				const keyword = ident.decode(node.name).toLowerCase();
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
