import { type ComponentType, lazy, Suspense, useState } from 'react';

import { Feedback } from '@/design-system/patterns/Feedback';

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
						<Feedback
							role="alert"
							title={`Couldn’t load ${name}`}
							retry={() => setContent(createPanel)}
						>
							Check your connection. Your files are still open.
						</Feedback>
					),
				};
			}
		});
	}
	return (
		<Suspense fallback={<Feedback>Loading {name}…</Feedback>}>
			<Content {...panelProps} />
		</Suspense>
	);
}
