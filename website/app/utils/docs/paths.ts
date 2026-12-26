export const referencePath = 'api/reference';
export const referenceUrl = `/docs/${referencePath}`;

export const editUrl = (path: string) =>
	path.startsWith(`${referencePath}/`)
		? 'https://github.com/fontsource/fontsource/tree/main/api/worker/src/routes'
		: `https://github.com/fontsource/fontsource/edit/main/website/docs/${path}`;
