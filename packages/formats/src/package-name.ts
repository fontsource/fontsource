// Package rendering also runs in the CLI, without npm release validation.
export const packageName = (id: string, kind: 'static' | 'variable') =>
	`@fontsource${kind === 'variable' ? '-variable' : ''}/${id}`;
