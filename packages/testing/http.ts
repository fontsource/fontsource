import { http, passthrough } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll } from 'vitest';

export { http };

// Fail the test even if the application catches the network failure.
const errors: Error[] = [];
export const server = setupServer(
	http.all('*', ({ request }) => {
		if (request.url.startsWith('data:')) {
			return passthrough();
		}
		throw new Error(`Unexpected request: ${request.method} ${request.url}`);
	}),
);
server.events.on('unhandledException', ({ error }) => {
	errors.push(error);
});

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
	server.resetHandlers();
	if (errors.length) {
		throw new AggregateError(errors.splice(0), 'HTTP fixture failed');
	}
});
afterAll(() => server.close());
