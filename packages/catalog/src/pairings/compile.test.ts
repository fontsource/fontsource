import {
	type PairingQuery,
	type Position,
	projectPairings,
	supportsPairings,
} from '@fontsource-utils/formats/pairings';
import { expect, it } from 'vitest';

import { compiler } from './compile.ts';
import type { Catalog, Family } from './data.ts';
import { editorial } from './ranking.ts';

const samples = {
	ja: { heading: '見', body: '見', region: 'Jpan' },
	zh_Hant: { heading: '見', body: '見', region: 'Hant' },
	'zh-Hans': { heading: '見', body: '見', region: 'Hans' },
	en: { heading: 'Heading', body: 'Body' },
	fr_Latn: { heading: 'Le vent', body: 'Le vent du nord.' },
	de_Latn: { heading: 'Frühling', body: 'Frühling' },
	hi: { heading: 'हवा', body: 'हवा' },
};
function font(id: string, width = 500): Family {
	return {
		id,
		name: id,
		classifications: ['sans-serif'],
		scripts: ['Latn'],
		tags: [],
		versions: { static: '6.0.1' },
		ranges: ['U+0020-007E'],
		sheets: {
			'400.css': {
				weight: '400',
				files: [{ file: `${id}.woff2`, bytes: 20, range: 0 }],
				metrics: { advances: [width, 500], cap: 700, x: 500 },
			},
		},
	};
}
function prepare(family: Family, fonts: Family[]) {
	const companions: Catalog = Object.fromEntries(fonts.map((f) => [f.id, f]));
	const { compile, languages } = compiler(companions, samples);
	const record = compile(family);
	const index = { samples: languages, companions, families: {} };
	return (query: PairingQuery = {}) => projectPairings(index, record, query);
}
const picks = (
	role: NonNullable<ReturnType<typeof projectPairings>[Position]>,
) => role.companions.map((f) => f.id);
it('uses variable coverage when the static companion lacks a sample character', () => {
	const anchor = font('anchor');
	anchor.ranges = ['U+0020-00FF'];
	const companion = font('companion');
	companion.versions.variable = '6.0.2';
	companion.ranges.push('U+0020-00FF');
	companion.sheets['wght.css'] = {
		weight: '300 800',
		files: [{ file: 'variable.woff2', bytes: 20, range: 1 }],
	};
	expect(
		prepare(anchor, [companion])({ language: 'de_Latn' }).heading.companions,
	).toMatchObject([{ id: 'companion', variable: true }]);
});
it('does not infer regional support from shared Han characters', () => {
	const anchor = { ...font('jp'), scripts: ['Jpan'], ranges: ['U+898B'] };
	const page = prepare(anchor, [
		{ ...anchor, id: 'cn', scripts: ['Hans'] },
		{ ...anchor, id: 'other' },
	]);
	expect(page({ language: 'zh-Hans' }).heading.anchor).toBeNull();
	expect(page({ language: 'zh_Hant' }).heading.anchor).toBeNull();
	const tw = { ...anchor, id: 'tw', scripts: ['Hant'] };
	expect(
		picks(
			prepare(tw, [anchor, { ...tw, id: 'other' }])({ language: 'zh_Hant' })
				.heading,
		),
	).toEqual(['other']);
	expect(page({ preferred: 'zh-Hans' }).heading).toMatchObject({
		language: 'ja',
		companions: [{ id: 'other' }],
	});
});

it('only fills gaps in the public English shortlist with editorial backups', () => {
	const marked = (id: string, w: number) => ({
		...font(id, w),
		tags: ['geometric'],
	});
	const anchor = {
		...marked('fira-code', 480),
		classifications: ['monospace'],
	};
	const compile = (narrow: number, twin: number) =>
		prepare(anchor, [
			marked('narrow', narrow),
			marked('edge', 400),
			marked('close', 500),
			marked('twin', twin),
			font('wide', 700),
			font('example', 510),
			{ ...font('fira-sans', 550), scripts: ['Cyrl'] },
		]);
	const page = compile(398, 500);
	const english = picks(page().heading);
	expect(english).toHaveLength(4);
	expect(english).toContain('edge');
	expect(english).not.toContain('narrow');
	expect(english.filter((id) => id === 'close' || id === 'twin')).toHaveLength(
		1,
	);
	expect(english).toContain('fira-sans');
	const original = ['close', 'edge', 'narrow', 'twin'];
	expect(picks(compile(480, 520)().heading).sort()).toEqual(original);
	expect(
		picks(page({ view: 'candidates' }).heading)
			.slice(0, 4)
			.sort(),
	).toEqual(original);
	expect(picks(page({ language: 'fr_Latn' }).heading).sort()).toEqual(original);
});
it('keeps language-specific coverage when ordinary samples share a ranking', () => {
	const extended = (id: string) => ({ ...font(id), ranges: ['U+0020-00FF'] });
	const page = prepare(extended('anchor'), [
		extended('extended'),
		font('ascii'),
	]);
	expect(picks(page({ language: 'fr_Latn' }).heading).sort()).toEqual([
		'ascii',
		'extended',
	]);
	expect(picks(page({ language: 'de_Latn' }).heading)).toEqual(['extended']);
});

it('protects curated weights, exact styles and sample coverage for new families', () => {
	const roboto = font('roboto');
	roboto.versions.variable = '6.0.2';
	roboto.sheets['wght.css'] = {
		weight: '100 900',
		files: [{ file: 'roboto-wght.woff2', bytes: 100, range: 0 }],
	};
	const oswald = font('oswald');
	oswald.sheets['600.css'] = {
		weight: '600',
		files: [{ file: 'oswald-600.woff2', bytes: 22, range: 0 }],
	};
	const page = prepare(roboto, [font('other'), oswald, roboto]);
	expect(page({ weight: 513 }).body).toMatchObject({
		anchor: { weight: 513, version: '6.0.2' },
		companions: [{ id: 'oswald', weight: 600 }, { id: 'other' }],
	});
	expect(page({ weight: 400 }).body?.anchor?.variable).toBe(false);
	expect(page({ italic: '1' }).heading.companions).toEqual([]);
	expect(page({ language: 'hi' }).body?.companions).toEqual([]);
	expect(page({ preferred: 'hi' }).body?.language).toBe('en');
	const fresh = { ...font('new-mono'), classifications: ['monospace'] };
	expect(prepare(fresh, [roboto, oswald])().body?.companions).toHaveLength(2);
	expect(
		prepare({ ...fresh, classifications: ['display'] }, [fresh, roboto])().body,
	).toBeNull();
});
it('keeps small caps for headings, never relaxes coverage and honors directional pins', () => {
	const caps = font('caps');
	caps.sheets['400.css'].metrics = {
		advances: [500],
		x: 600,
		cap: 700,
		flatLatin: true,
	};
	const anchor = font('example');
	const absent = { ...font('absent'), ranges: ['U+0030-0039'] };
	const page = prepare(anchor, [absent, caps])();
	expect(page.heading.companions).toEqual([]);
	expect(page.body?.companions[0].id).toBe('caps');
	editorial.push(
		{ heading: anchor.id, body: caps.id, decision: 'pin' },
		{ heading: anchor.id, body: absent.id, decision: 'pin' },
	);
	try {
		expect(picks(prepare(anchor, [caps, absent])().heading)).toEqual(['caps']);
	} finally {
		editorial.splice(-2);
	}
});
it('requires a text language and excludes notation even with coverage', () => {
	const family = {
		status: 'active',
		classifications: ['sans-serif'],
		languages: ['en_Latn'],
	};
	expect(supportsPairings(family)).toBe(true);
	expect(supportsPairings({ ...family, languages: [] })).toBe(false);
	expect(supportsPairings({ ...family, primaryScript: 'Zmth' })).toBe(false);
	expect(supportsPairings({ ...family, classifications: ['symbols'] })).toBe(
		false,
	);
});

it('keeps matches beyond the public cutoff for local character filtering', () => {
	const only = font('thermometer');
	only.scripts = ['Cyrl'];
	only.ranges = ['U+0020-007E, U+2103'];
	const page = prepare(font('inter'), [
		...Array.from({ length: 21 }, (_, i) => font(`font-${i}`)),
		only,
	]);
	expect(page().heading.companions).toHaveLength(4);
	const all = page({ view: 'candidates' }).heading.companions;
	expect(all).toHaveLength(22);
	expect(all.at(-1)).toMatchObject({
		id: only.id,
		coverage: 'U+0020-007E, U+2103',
	});
});
it('fits the default to a variable-only italic range without clamping explicit choices', () => {
	const family = font('example');
	family.versions.variable = '6.0.1';
	family.sheets['wght-italic.css'] = {
		...family.sheets['400.css'],
		weight: '500 550',
	};
	const page = prepare(family, []);
	expect(page({ italic: '1' }).heading.anchor?.weight).toBe(550);
	expect(page({ italic: '1', weight: 600 }).heading.anchor).toBeNull();
});
it('fits default italic weights without changing explicit choices', () => {
	const cardo = font('cardo');
	const normal = cardo.sheets['400.css'];
	cardo.sheets = {
		'700.css': { ...normal, weight: '700' },
		'400-italic.css': normal,
	};
	const page = prepare(cardo, [font('example')]);
	expect(page().heading.anchor?.weight).toBe(700);
	expect(page({ italic: '1' }).heading.anchor).toMatchObject({
		weight: 400,
		italic: true,
	});
	expect(page({ italic: '1', weight: 700 }).heading.anchor).toBeNull();
});
