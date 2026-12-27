import { sha256 } from '@fontsource-utils/formats/content';

export async function stageView(data: unknown) {
	const { putObject } = await import('@fontsource-utils/registry/storage');
	const body = Buffer.from(JSON.stringify(data));
	const hash = sha256(body);
	await putObject({
		kind: 'metadata',
		key: `views/sha256/${hash}`,
		sha256: hash,
		size: body.length,
		contentType: 'application/json',
		read: async () => body,
	});
	return hash;
}
