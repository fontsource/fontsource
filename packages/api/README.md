# @fontsource-utils/api

Internal workspace client for the [Fontsource API](https://api.fontsource.org/docs). Requires a runtime with Fetch.

```ts
import { createClient, getFont, listFonts } from '@fontsource-utils/api';

const fonts = await listFonts();
const roboto = await getFont({ id: 'roboto' });

const client = createClient({ baseUrl: 'http://localhost:8787' });
const local = await getFont({ id: 'roboto' }, { client });
```

Operations return the decoded body. HTTP failures throw an `ApiError` with `status`, the original `response` (including headers), and the decoded `body`. Network and cancellation errors pass through. Requests are not retried by default. Pass a custom `fetch` to inspect response headers or handle status codes before decoding. For operations without parameters, pass options as the first argument. For optional parameters, use `undefined` before the options.

Import response types such as `GetFontResponse` from the package root. The OpenAPI document is available at `@fontsource-utils/api/openapi.json`.

Run `mise run check-sdk` to compare the SDK and schema with the local Worker routes without writing to the checkout. Use `mise run generate-sdk` to update both. The private package exports source directly; do not edit `src/generated` by hand.
