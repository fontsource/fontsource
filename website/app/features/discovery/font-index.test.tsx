import { renderToStaticMarkup } from 'react-dom/server';
import { RouterContextProvider, StaticRouter } from 'react-router';
import { expect, it } from 'vitest';

import { serveApi } from '../../../test/api';
import { loader as index } from '../../routes/font-index.$letter';
import { FontIndex } from './FontIndex';

const args = (path: string) => {
	const url = new URL(path, 'https://fontsource.test');
	return {
		request: new Request(url),
		url,
		context: new RouterContextProvider(),
		pattern: path,
	};
};

it('links to published families by display name in the initial HTML', async () => {
	serveApi('/v1/packages', {
		one: { static: '1' },
		two: { variable: '1' },
		old: { static: '1' },
	});
	serveApi('/v1/families', [
		{ id: 'one', family: 'Different', displayName: 'Élan' },
		{ id: 'two', family: '42' },
		{ id: 'old', family: 'Early', deprecation: { retired: true } },
		{ id: 'missing', family: 'Extra' },
	]);
	const page = await index({
		...args('/font-index/e'),
		params: { letter: 'e' },
	});
	const html = renderToStaticMarkup(
		<StaticRouter location="/font-index/e">
			<FontIndex {...page.data} />
		</StaticRouter>,
	);
	expect(html.match(/href="[^"]+"/g)).toEqual([
		'href="/browse"',
		'href="/font-index/e"',
		'href="/font-index/other"',
		'href="/fonts/one"',
	]);
	await expect(
		index({ ...args('/font-index/z'), params: { letter: 'z' } }),
	).rejects.toMatchObject({ status: 404 });
});
