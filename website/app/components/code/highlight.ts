import {
	type CodeHighlightAdapter,
	stripShikiCodeBlocks,
} from '@mantine/code-highlight';
import type { HighlighterCore, LanguageInput } from 'shiki/core';

import { fontsourceCodeTheme } from './theme';

const languageAliases: Record<string, string> = {
	bash: 'shellscript',
	cjs: 'javascript',
	cts: 'typescript',
	js: 'javascript',
	mjs: 'javascript',
	mts: 'typescript',
	plain: 'plaintext',
	sh: 'shellscript',
	shell: 'shellscript',
	text: 'plaintext',
	ts: 'typescript',
	txt: 'plaintext',
	zsh: 'shellscript',
};

const languageLabels: Record<string, string> = {
	javascript: 'js',
	plaintext: 'txt',
	typescript: 'ts',
};

export const displayLanguage = (language: string) =>
	languageLabels[language] ?? language;

export const highlightLanguage = (language: string) => {
	const normalized = language.trim().toLowerCase();

	return languageAliases[normalized] ?? normalized;
};

const highlighterLanguages: Record<string, LanguageInput> = {
	css: () => import('shiki/langs/css.mjs'),
	html: () => import('shiki/langs/html.mjs'),
	javascript: () => import('shiki/langs/javascript.mjs'),
	json: () => import('shiki/langs/json.mjs'),
	jsx: () => import('shiki/langs/jsx.mjs'),
	scss: () => import('shiki/langs/scss.mjs'),
	shellscript: () => import('shiki/langs/shellscript.mjs'),
	svelte: () => import('shiki/langs/svelte.mjs'),
	tsx: () => import('shiki/langs/tsx.mjs'),
	typescript: () => import('shiki/langs/typescript.mjs'),
};

const createCodeHighlighter = async () => {
	const [{ createHighlighterCore }, { createJavaScriptRegexEngine }] =
		await Promise.all([
			import('shiki/core'),
			import('shiki/engine/javascript'),
		]);

	return createHighlighterCore({
		engine: createJavaScriptRegexEngine(),
		langs: [],
		themes: [fontsourceCodeTheme],
	});
};

let highlighterPromise: Promise<HighlighterCore> | undefined;

const loadHighlighter = () => {
	highlighterPromise ??= createCodeHighlighter();
	return highlighterPromise;
};

export const codeHighlightAdapter: CodeHighlightAdapter = {
	loadContext: loadHighlighter,
	loadLanguage: (highlighter: HighlighterCore, language) => {
		if (
			Object.hasOwn(highlighterLanguages, language) &&
			!highlighter.getLoadedLanguages().includes(language)
		) {
			return highlighter.loadLanguage(highlighterLanguages[language]);
		}
		return undefined;
	},
	getHighlighter:
		(highlighter) =>
		({ code, language }) => {
			const lang = highlightLanguage(language ?? 'plaintext');
			if (
				!highlighter ||
				(lang !== 'plaintext' &&
					lang !== 'ansi' &&
					!highlighter.getLoadedLanguages().includes(lang))
			) {
				return { highlightedCode: code, isHighlighted: false };
			}

			try {
				return {
					highlightedCode: stripShikiCodeBlocks(
						highlighter.codeToHtml(code, {
							lang,
							theme: fontsourceCodeTheme.name,
						}),
					),
					isHighlighted: true,
				};
			} catch (error) {
				if (!(error instanceof SyntaxError)) {
					throw error;
				}
				return { highlightedCode: code, isHighlighted: false };
			}
		},
};
