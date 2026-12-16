import { Alert, Button } from '@mantine/core';
import { type ComponentType, lazy, Suspense, useState } from 'react';

// A chunk can fail to load after the user has opened a private file. Retry
// just that panel, without remounting the session or losing the other panel.
export function LazyPanel<Props extends object>({
	name,
	load,
	panelProps,
}: {
	name: string;
	load: () => Promise<ComponentType<Props>>;
	panelProps: Props;
}) {
	const [Content, setContent] = useState(createPanel);
	function createPanel(): ComponentType<Props> {
		return lazy(async () => {
			try {
				return { default: await load() };
			} catch {
				return {
					default: () => (
						<Alert role="alert" color="red" title={`Couldn’t load ${name}`}>
							Check your connection. Your files are still open.{' '}
							<Button variant="subtle" onClick={() => setContent(createPanel)}>
								Try again
							</Button>
						</Alert>
					),
				};
			}
		});
	}
	return (
		<Suspense fallback={<p role="status">Loading {name}…</p>}>
			<Content {...panelProps} />
		</Suspense>
	);
}
