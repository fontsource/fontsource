import { http, server } from '@fontsource-utils/testing/http';

const sha = '9'.repeat(40);
const api = 'https://api.github.com/repos/fontsource/fontsource';
const raw = `https://raw.githubusercontent.com/fontsource/fontsource/${sha}/registry/data`;

export function mockRecipeRegistry(
	state?: 'google' | 'held' | 'active' | 'deprecated' | 'truncated' | 'missing',
) {
	const tree = (ids: string[]) =>
		Response.json({
			truncated: state === 'truncated',
			tree: ids.map((path) => ({ type: 'tree', mode: '040000', path })),
		});
	const listed =
		state === 'deprecated' || state === 'active' || state === 'missing';
	server.use(
		http.get(`${api}/commits/main`, () => new Response(sha)),
		http.get(
			new RegExp(
				`/repos/fontsource/fontsource/git/trees/${sha}:registry/data/families/google$`,
			),
			() => tree(state === 'google' ? ['abel', 'recursive'] : ['abel']),
		),
		http.get(
			new RegExp(
				`/repos/fontsource/fontsource/git/trees/${sha}:registry/data/families/fontsource$`,
			),
			() => tree(listed ? ['example', 'recursive'] : ['example']),
		),
		http.get(`${raw}/upstreams.json`, () =>
			Response.json({
				googleFonts: {
					repository: 'google/fonts',
					revision: sha,
					heldMigrations: state === 'held' ? ['recursive'] : undefined,
				},
				googleIcons: {
					repository: 'google/material-design-icons',
					revision: sha,
				},
				namFiles: { repository: 'googlefonts/nam-files', revision: sha },
				fontFiles: { repository: 'fontsource/font-files', revision: sha },
			}),
		),
		http.get(`${raw}/families/fontsource/recursive/family.json`, () =>
			state === 'missing'
				? new Response(null, { status: 404 })
				: Response.json({ family: 'Recursive', status: state }),
		),
	);
}
