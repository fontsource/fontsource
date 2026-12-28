interface Turnstile {
	render: (
		container: HTMLElement,
		options: {
			sitekey: string;
			action: string;
			appearance: 'interaction-only';
			size: 'compact';
			callback: (token: string) => void;
			'error-callback': () => void;
			'timeout-callback': () => void;
		},
	) => string;
	remove: (id: string) => void;
}

declare global {
	interface Window {
		turnstile?: Turnstile;
	}
}

// Load only after a valid submission. Each attempt needs a fresh, single-use token.
function verify(sitekey: string, container: HTMLElement, signal: AbortSignal) {
	let widget: string | undefined;
	let script: HTMLScriptElement | undefined;
	return new Promise<string>((resolve, reject) => {
		const fail = () => reject(new Error('Verification unavailable'));
		const render = () => {
			if (!window.turnstile || signal.aborted) {
				return fail();
			}
			try {
				widget = window.turnstile.render(container, {
					sitekey,
					action: 'newsletter',
					appearance: 'interaction-only',
					size: 'compact',
					callback: resolve,
					'error-callback': fail,
					'timeout-callback': fail,
				});
			} catch {
				fail();
			}
		};
		signal.addEventListener('abort', fail, { once: true });
		if (window.turnstile) {
			return render();
		}
		script = document.createElement('script');
		script.src =
			'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
		script.onload = render;
		script.onerror = fail;
		document.head.appendChild(script);
	}).finally(() => {
		if (script) {
			script.onload = null;
			script.onerror = null;
		}
		if (widget !== undefined) {
			window.turnstile?.remove(widget);
		} else {
			script?.remove();
		}
	});
}

export type SignupResult =
	'requested' | 'invalid' | 'verification' | 'limited' | 'failed';

export async function subscribe(
	sitekey: string | null,
	email: string,
	container: HTMLElement,
	signal: AbortSignal,
): Promise<SignupResult> {
	if (!sitekey) {
		return 'failed';
	}
	const token = await verify(sitekey, container, signal).catch(() => null);
	if (!token) {
		return 'verification';
	}

	const response = await fetch('/resources/newsletter', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ email, token }),
		signal,
	});
	switch (response.status) {
		case 202:
			return 'requested';
		case 400:
			return 'invalid';
		case 403:
			return 'verification';
		case 429:
			return 'limited';
		default:
			return 'failed';
	}
}
