import { join } from 'node:path';

import { loadFontFixture } from '@fontsource-utils/font-fixtures';
import { writeFixture } from '@fontsource-utils/testing/files';
import { commitAll, createGitRepository } from '@fontsource-utils/testing/git';

import { writeJson } from '../shared.ts';

export const copyFont = (repository: string, fixture: string, path: string) =>
	writeFixture(repository, path, loadFontFixture(fixture));

export const createGoogleRepository = async () => {
	const repository = await createGitRepository('google-fonts');
	await copyFont(
		repository,
		'abel-latin-400-normal.ttf',
		'ofl/abel/Abel-Regular.ttf',
	);
	await copyFont(
		repository,
		'recursive-latin-full-normal.ttf',
		'ofl/recursive/Recursive.ttf',
	);
	await copyFont(
		repository,
		'abel-latin-400-normal.ttf',
		'ofl/stalesans/StaleSans-Regular.ttf',
	);
	await writeFixture(
		repository,
		'ofl/abel/METADATA.pb',
		`name: "Abel"
designer: "MADType"
license: "OFL"
category: "SANS_SERIF"
date_added: "2011-08-03"
fonts {
  name: "Abel"
  style: "normal"
  weight: 400
  filename: "Abel-Regular.ttf"
  post_script_name: "Abel-Regular"
  full_name: "Abel Regular"
  copyright: "Copyright Abel"
}
subsets: "symbols2"
subsets: "latin"
subsets: "menu"
primary_script: "Latn"
primary_language: "en_Latn"
sample_text {
  styles: "All people are born free"
  tester: "All people are born free and equal"
}
`,
	);
	await writeFixture(
		repository,
		'ofl/recursive/METADATA.pb',
		`name: "Recursive Sans"
designer: "Arrow Type"
minisite_url: "https://example.org/recursive"
source {
  repository_url: "https://github.com/arrowtype/recursive"
  commit: "abc123"
}
license: "OFL"
category: "SANS_SERIF"
date_added: "2020-01-01"
stroke: "SANS_SERIF"
classifications: "DISPLAY"
fonts {
  name: "Recursive"
  style: "normal"
  weight: 400
  filename: "Recursive.ttf"
  post_script_name: "Recursive"
  full_name: "Recursive"
  copyright: "Copyright Recursive"
}
subsets: "latin"
subsets: "menu"
`,
	);
	await writeFixture(
		repository,
		'ofl/stalesans/METADATA.pb',
		`name: "Stale Sans"
designer: "Registry Tests"
license: "OFL"
category: "SANS_SERIF"
date_added: "2026-01-01"
fonts {
  name: "Stale Sans"
  style: "normal"
  weight: 400
  filename: "StaleSans-Regular.ttf"
  post_script_name: "StaleSans-Regular"
  full_name: "Stale Sans Regular"
}
subsets: "latin"
`,
	);
	for (const id of ['abel', 'recursive', 'stalesans']) {
		await writeFixture(repository, `ofl/${id}/OFL.txt`, `License for ${id}\n`);
	}
	await writeFixture(
		repository,
		'tags/all/families.csv',
		`Abel,,/Expressive/Active,10
Abel,,/Expressive/Business,75
Abel,,/Quality/Drawing,90
Abel,"wdth,wght@75,400",/Theme/Stencil,100
Recursive Sans,,/Sans/Humanist,50
`,
	);
	await writeFixture(
		repository,
		'ofl/abel/DESCRIPTION.en_us.html',
		'<h1>Abel</h1><script>alert(1)</script><a href="javascript:alert(1)">bad</a><a href="https://example.com/info">safe</a>',
	);
	await writeFixture(
		repository,
		'axisregistry/Lib/axisregistry/data/weight.textproto',
		`tag: "wght"
display_name: "Weight"
min_value: 1
default_value: 400
max_value: 1000
precision: 0
description: "Weight " "axis"
fallback { name: "Regular" value: 400 }
fallback_only: false
`,
	);
	await writeFixture(
		repository,
		'lang/Lib/gflanguages/data/languages/en_Latn.textproto',
		`id: "en_Latn"
language: "en"
script: "Latn"
name: "English"
autonym: "English"
exemplar_chars {
  base: "A {BC} 𐌀"
  not_required: "𐌀"
}
sample_text {
  styles: "All people are born free"
  tester: "All people are born free and equal"
}
`,
	);
	await writeFixture(
		repository,
		'lang/Lib/gflanguages/data/languages/zy_Latn.textproto',
		`id: "zy_Latn"
language: "zy"
script: "Latn"
name: "Sample-only test language"
sample_text {
  styles: "A 🫠."
}
`,
	);
	await writeFixture(
		repository,
		'lang/Lib/gflanguages/data/languages/zz_Latn.textproto',
		`id: "zz_Latn"
language: "zz"
script: "Latn"
name: "Normalization test language"
exemplar_chars {
  base: "{Å} 🫠"
}
`,
	);
	return {
		repository,
		revision: commitAll(repository, 'initial Google snapshot'),
	};
};

const createNamRepository = async () => {
	const repository = await createGitRepository('nam-files');
	await writeFixture(
		repository,
		'Lib/gfsubsets/data/latin_unique-glyphs.nam',
		'0x0020 SPACE\n0x0021 EXCLAMATION\n0x0022 QUOTATION MARK\n',
	);
	await writeFixture(
		repository,
		'Lib/gfsubsets/data/japanese_unique-glyphs.nam',
		'0x3042 HIRAGANA LETTER A\n',
	);
	await writeFixture(
		repository,
		'slices/japanese_default.txt',
		'subsets { codepoints: 66 }\nsubsets { codepoints: 65 }\n',
	);
	return {
		repository,
		revision: commitAll(repository, 'initial NAM snapshot'),
	};
};

const createGoogleIconsRepository = async () => {
	const repository = await createGitRepository('google-icons');
	const staticFonts = [
		'MaterialIcons-Regular.ttf',
		'MaterialIconsOutlined-Regular.otf',
		'MaterialIconsRound-Regular.otf',
		'MaterialIconsSharp-Regular.otf',
		'MaterialIconsTwoTone-Regular.otf',
	];
	const variableFonts = [
		'MaterialSymbolsOutlined[FILL,GRAD,opsz,wght].ttf',
		'MaterialSymbolsRounded[FILL,GRAD,opsz,wght].ttf',
		'MaterialSymbolsSharp[FILL,GRAD,opsz,wght].ttf',
	];
	for (const filename of staticFonts) {
		await copyFont(repository, 'abel-latin-400-normal.ttf', `font/${filename}`);
		await writeFixture(
			repository,
			`font/${filename.replace(/\.(?:otf|ttf)$/, '.codepoints')}`,
			filename === 'MaterialIcons-Regular.ttf'
				? 'flourescent 41\nflourescent 42\n'
				: 'home 41\n',
		);
	}
	for (const filename of variableFonts) {
		await copyFont(
			repository,
			'recursive-latin-full-normal.ttf',
			`variablefont/${filename}`,
		);
		await writeFixture(
			repository,
			`variablefont/${filename.replace(/\.ttf$/, '.codepoints')}`,
			'home 41\nsettings 42\n',
		);
	}
	await writeJson(join(repository, 'update/current_versions.json'), {
		'action::flourescent': 1,
		'action::home': 1,
		'action::settings': 1,
		'symbols::home': 1,
	});
	await writeFixture(repository, 'LICENSE', 'Apache License\n');
	return {
		repository,
		revision: commitAll(repository, 'initial Google icons snapshot'),
	};
};

export const createFontFilesRepository = async () => {
	const repository = await createGitRepository('font-files');
	await copyFont(
		repository,
		'abel-latin-400-normal.ttf',
		'sources/example/files/Example-Regular.ttf',
	);
	await copyFont(
		repository,
		'abel-latin-400-normal.ttf',
		'sources/symbols/files/Symbols-Regular.ttf',
	);
	await writeJson(join(repository, 'sources/example/metadata.json'), {
		id: 'example',
		family: 'Example',
		classifications: ['display', 'sans-serif'],
		tags: ['theme/stencil'],
		primaryLanguage: 'zz_Latn',
		primaryScript: 'Latn',
		designer: 'Registry Tests',
		dateAdded: '2026-01-02',
		license: {
			id: 'OFL-1.1',
			url: 'https://openfontlicense.org/open-font-license-official-text/',
		},
		sourceFiles: [
			{
				path: 'files/Example-Regular.ttf',
				variant: { weight: 400, style: 'normal' },
			},
		],
	});
	await writeFixture(
		repository,
		'sources/example/license.txt',
		'Example license\n',
	);
	await writeFixture(
		repository,
		'sources/example/description.en-US.md',
		'# Example\n',
	);
	await writeJson(join(repository, 'sources/symbols/metadata.json'), {
		id: 'symbols',
		family: 'Symbols',
		classifications: ['symbols'],
		languages: [],
		primaryLanguage: 'en_Latn',
		primaryScript: 'Latn',
		license: {
			id: 'OFL-1.1',
			url: 'https://openfontlicense.org/open-font-license-official-text/',
		},
		sourceFiles: [{ path: 'files/Symbols-Regular.ttf' }],
	});
	await writeFixture(repository, 'sources/symbols/icons.codepoints', 'a 61\n');
	await writeFixture(
		repository,
		'sources/symbols/license.txt',
		'Symbols license\n',
	);
	return {
		repository,
		revision: commitAll(repository, 'initial Fontsource snapshot'),
	};
};

export async function createUpstreams() {
	return {
		google: await createGoogleRepository(),
		googleIcons: await createGoogleIconsRepository(),
		nam: await createNamRepository(),
		fontFiles: await createFontFilesRepository(),
	};
}
