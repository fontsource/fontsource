import '@/styles/base';
import '@mantine/core/styles/SimpleGrid.css';

import { MantineProvider } from '@mantine/core';
import type { Preview } from '@storybook/react-vite';
import { createContext, type ReactNode, useContext, useState } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';

import { theme } from '@/styles/theme';

const Content = createContext<ReactNode>(null);
function Canvas() {
	return useContext(Content);
}
function StoryRouter({
	children,
	path,
}: {
	children: ReactNode;
	path: string;
}) {
	const [router] = useState(() =>
		createMemoryRouter([{ path: '*', Component: Canvas }], {
			initialEntries: [path],
		}),
	);
	return (
		<Content.Provider value={children}>
			<RouterProvider router={router} />
		</Content.Provider>
	);
}

const preview: Preview = {
	globalTypes: {
		theme: {
			description: 'Color scheme',
			toolbar: { icon: 'mirror', items: ['light', 'dark'], dynamicTitle: true },
		},
	},
	initialGlobals: { theme: 'light' },
	decorators: [
		(Story, { globals, id, parameters }) => (
			<MantineProvider
				theme={theme}
				forceColorScheme={globals.theme === 'dark' ? 'dark' : 'light'}
			>
				<StoryRouter key={id} path={parameters.route ?? '/'}>
					<Story />
				</StoryRouter>
			</MantineProvider>
		),
	],
	parameters: {
		options: {
			storySort: {
				order: [
					'Foundations',
					['Introduction', 'Theme'],
					'Controls',
					'Patterns',
					'Features',
					'Pages',
					'Comparisons',
				],
			},
		},
		viewport: {
			options: Object.fromEntries(
				[320, 375, 576, 768, 992, 1200, 1408].map((width) => [
					width,
					{
						name: `${width} px`,
						styles: { width: `${width}px`, height: '900px' },
					},
				]),
			),
		},
	},
};
export default preview;
