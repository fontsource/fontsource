import { describe, expect, it } from 'vitest';

import { parseGoogleFamily } from './metadata.ts';

const ABEL_METADATA = `
name: "Abel"
designer: "MADType"
license: "OFL"
category: "SANS_SERIF"
date_added: "2011-08-03"
stroke: "SANS_SERIF"
classifications: "DISPLAY"
fonts {
  name: "Abel"
  style: "normal"
  weight: 400
  filename: "Abel-Regular.ttf"
  post_script_name: "Abel-Regular"
  full_name: "Abel Regular"
  position {
    tag: "wght"
    position: 400.0
  }
}
subsets: "latin"
languages: "en_Latn"
primary_script: "Latn"
primary_language: "en_Latn"
sample_text {
  styles: "All people are born free"
  tester: "All people are born free and equal"
}
minisite_url: "https://example.org/fonts/abel#styles"
source {
  repository_url: "https://github.com/librefonts/abel"
  commit: "abc123"
}
`;

describe('Google provider schema', () => {
	it('accepts current Google metadata and the documented position exception', () => {
		expect(parseGoogleFamily(ABEL_METADATA)).toMatchObject({
			name: 'Abel',
			stroke: 'SANS_SERIF',
			classifications: ['DISPLAY'],
			fonts: [{ filename: 'Abel-Regular.ttf' }],
			languages: ['en_Latn'],
			primaryLanguage: 'en_Latn',
			primaryScript: 'Latn',
			sampleText: {
				short: 'All people are born free',
				long: 'All people are born free and equal',
			},
			project: {
				repository: 'https://github.com/librefonts/abel',
				revision: 'abc123',
				homepage: 'https://example.org/fonts/abel#styles',
			},
		});
	});

	it.each([
		'not a URL',
		'https:/example.org',
		'http://example.org/abel',
		'https://user:password@example.org/',
		'https://github.com/librefonts/abel/',
		'https://fonts.google.com/icons',
	])('keeps the source without an unsuitable minisite: %s', (url) => {
		const metadata = ABEL_METADATA.replace(
			'https://example.org/fonts/abel#styles',
			url,
		);
		expect(parseGoogleFamily(metadata).project).toEqual({
			repository: 'https://github.com/librefonts/abel',
			revision: 'abc123',
		});
	});

	it('fails when the pinned provider contract gains an unknown field', () => {
		expect(() =>
			parseGoogleFamily(`${ABEL_METADATA}\nnew_field: true`),
		).toThrow(/unknown field 'new_field'/);
	});

	it('fails when required provider metadata is missing', () => {
		expect(() =>
			parseGoogleFamily(ABEL_METADATA.replace('name: "Abel"\n', '')),
		).toThrow(/missing required field/);
	});

	it('rejects long sample text without a short sample', () => {
		expect(() =>
			parseGoogleFamily(
				ABEL_METADATA.replace('  styles: "All people are born free"\n', ''),
			),
		).toThrow('Google sample text tester requires styles text');
	});

	it('does not silently accept an upstream-reserved field', () => {
		expect(() =>
			parseGoogleFamily(`${ABEL_METADATA}
axes {
  tag: "wght"
  min_value: 100
  default_value: 400
  max_value: 900
}`),
		).toThrow(/unknown field 'default_value'/);
	});
});
