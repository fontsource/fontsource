import '@/styles/base';
import '@mantine/core/styles/SimpleGrid.css';

import { MantineProvider } from '@mantine/core';
import {
	DocsContainer,
	type DocsContainerProps,
} from '@storybook/addon-docs/blocks';
import type { Preview } from '@storybook/react-vite';
import {
	createContext,
	type PropsWithChildren,
	type ReactNode,
	useContext,
	useState,
	useSyncExternalStore,
} from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { GLOBALS_UPDATED } from 'storybook/internal/core-events';
import { useGlobals } from 'storybook/preview-api';
import { themes } from 'storybook/theming';

import { theme } from '@/styles/theme';
import { darkTheme } from './theme';

function ThemedDocs({
	context,
	children,
}: PropsWithChildren<DocsContainerProps>) {
	const scheme = useSyncExternalStore(
		(notify) => {
			context.channel.on(GLOBALS_UPDATED, notify);
			return () => context.channel.off(GLOBALS_UPDATED, notify);
		},
		() => context.getStoryContext(context.storyById()).globals.theme,
	);
	return (
		<DocsContainer
			context={context}
			theme={scheme === 'dark' ? darkTheme : themes.light}
		>
			{children}
		</DocsContainer>
	);
}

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
	initialGlobals: { theme: 'dark' },
	decorators: [
		(Story, { globals, id, parameters }) => {
			const [, updateGlobals] = useGlobals();
			const scheme = globals.theme === 'dark' ? 'dark' : 'light';
			return (
				<MantineProvider
					theme={theme}
					colorSchemeManager={{
						get: () => scheme,
						set: (theme) => updateGlobals({ theme }),
						subscribe: (notify) => notify(scheme),
						unsubscribe: () => {},
						clear: () => updateGlobals({ theme: 'dark' }),
					}}
				>
					<StoryRouter key={id} path={parameters.route ?? '/'}>
						<Story />
					</StoryRouter>
				</MantineProvider>
			);
		},
	],
	parameters: {
		docs: { container: ThemedDocs },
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
