import './api-operation.css';

import spec from '@fontsource-utils/api/openapi.json';
import { asMarkdown } from 'fumadocs-core/server';
import type { Document, OperationItem } from 'fumadocs-openapi';
import { createOpenAPIPage } from 'fumadocs-openapi/ui';
import { CodeBlock } from 'fumadocs-ui/components/codeblock';

import { CodeHighlight } from '@/components/code/Code';

// The relative server in Swagger points to the Worker. Here it would point
// to the website instead, including in copied request examples.
const payload = {
	bundled: {
		...spec,
		servers: spec.servers.filter((server) => server.url.startsWith('https://')),
	} as Document,
};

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
		const definition = payload.bundled.paths?.[path]?.[method];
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
