interface PreviewStylesheet {
	link: HTMLLinkElement;
	owned: boolean;
	loaded: Promise<void>;
}

const stylesheets = new Map<string, PreviewStylesheet>();

export const resetPreviewStylesheet = (href: string) => {
	const url = new URL(href, document.baseURI).href;
	const cached = stylesheets.get(url);
	// A failed CSS FontFace stays errored even after connectivity returns.
	if (cached?.owned) {
		cached.link.remove();
		stylesheets.delete(url);
	}
};

export const loadPreviewStylesheet = (url: string): Promise<void> => {
	const href = new URL(url, document.baseURI).href;
	const cached = stylesheets.get(href);

	// Browse also renders route-owned links, which disappear on navigation.
	if (cached?.link.isConnected) {
		return cached.loaded;
	}

	const existing = Array.from(
		document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'),
	).find((link) => link.href === href);
	const link = existing ?? document.createElement('link');

	const loaded = new Promise<void>((resolve, reject) => {
		if (link.sheet) {
			resolve();
			return;
		}

		const cleanup = () => {
			link.removeEventListener('load', onLoad);
			link.removeEventListener('error', onError);
		};

		const onLoad = () => {
			cleanup();
			resolve();
		};

		const onError = () => {
			cleanup();
			if (!existing) {
				link.remove();
				if (stylesheets.get(href)?.link === link) {
					stylesheets.delete(href);
				}
			}
			reject(new Error(`Stylesheet failed to load: ${href}`));
		};

		link.addEventListener('load', onLoad);
		link.addEventListener('error', onError);

		if (!existing) {
			link.rel = 'stylesheet';
			link.href = href;
			document.head.appendChild(link);
		}
	});

	stylesheets.set(href, { link, loaded, owned: !existing });

	return loaded;
};
