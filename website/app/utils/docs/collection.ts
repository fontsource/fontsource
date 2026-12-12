import { pageSchema } from 'fumadocs-core/source/schema';
import { defineDocs } from 'fumadocs-mdx/macro';
import { z } from 'zod';

export const docs = defineDocs({
	dir: 'docs',
	docs: {
		schema: pageSchema.extend({ description: z.string() }),
	},
});

export const docsClient = docs.client();
