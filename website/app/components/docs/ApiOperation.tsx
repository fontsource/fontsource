import './api-operation.css';

import spec from '@fontsource-utils/api/openapi.json' with { type: 'json' };
import { asMarkdown } from 'fumadocs-core/server';
import type { Document, OperationItem } from 'fumadocs-openapi';
import { createOpenAPIPage } from 'fumadocs-openapi/ui';
import { CodeBlock } from 'fumadocs-ui/components/codeblock';

import { CodeHighlight } from '@/components/code/Code';

// The relative server in Swagger points to the Worker. Here it would point
// to the website instead, including in copied request examples.
// biome-ignore lint/nursery/noUnsafeTypeAssertion: JSON imports widen OpenAPI string literals; the SDK check validates the bundled spec.
const document = spec as Document;
const bundled = structuredClone(document);
bundled.servers = spec.servers.filter((server) =>
	server.url.startsWith('https://'),
);

// Fumadocs samples binary schemas as "string". Label downloads only in the
// renderer, not in the API contract or the Markdown copy of the operation.
for (const item of Object.values(bundled.paths ?? {})) {
	const response = item?.get?.responses?.['200'];
	if (!response || !('content' in response)) {
		continue;
	}
	for (const [type, media] of Object.entries(response.content ?? {})) {
		if (
			'schema' in media &&
			typeof media.schema === 'object' &&
			'format' in media.schema &&
			media.schema.format === 'binary'
		) {
			media.example = `[Binary response: ${type}]`;
		}
	}
}

const payload = { bundled };

const OpenAPIPage = createOpenAPIPage({
	content: {
		renderAPIExampleLayout: ({ selector, usageTabs, responseTabs }) => (
			<section aria-labelledby="examples" className="api-examples">
				<h2 id="examples">Examples</h2>
				{selector}
				{usageTabs}
				{responseTabs}
			</section>
		),
	},
	components: {
		CodeBlock: ({ code, lang, codeblock }) => (
			<CodeBlock {...codeblock}>
				<CodeHighlight code={code} language={lang} />
			</CodeBlock>
		),
	},
});

export function ApiOperation(operation: OperationItem) {
	if (asMarkdown()) {
		const { path, method } = operation;
		const definition = document.paths?.[path]?.[method];
		return [
			`\`${method.toUpperCase()} ${path}\``,
			'',
			'```json',
			JSON.stringify(definition, null, 2),
			'```',
		].join('\n');
	}

	return (
		<div className="api-operation" data-method={operation.method.toUpperCase()}>
			<OpenAPIPage payload={payload} operations={[operation]} />
		</div>
	);
}
