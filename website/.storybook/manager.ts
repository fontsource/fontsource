import { GLOBALS_UPDATED } from 'storybook/internal/core-events';
import { addons } from 'storybook/manager-api';

import { darkTheme } from './theme';

addons.setConfig({
	layout: { showPanel: false },
	sidebar: { collapsedRoots: ['components', 'patterns', 'features', 'pages'] },
	theme: darkTheme,
});

// The logo is a regular link, so Storybook won't carry toolbar globals across.
addons.register('fontsource/home', (api) => {
	api.on(GLOBALS_UPDATED, ({ globals }) => {
		api.setOptions({
			theme: {
				brandUrl: `${darkTheme.brandUrl}&globals=theme:${globals.theme}`,
			},
		});
	});
});
