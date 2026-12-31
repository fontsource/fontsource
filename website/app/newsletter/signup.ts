import { preload } from 'react-dom';

const turnstileScript =
	'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

export function preloadTurnstile() {
	preload(turnstileScript, { as: 'script' });
}

interface Turnstile {
	render: (
		container: HTMLElement,
		options: {
			sitekey: string;
			action: string;
			appearance: 'interaction-only';
			size: 'flexible' | 'compact';
			theme: 'light' | 'dark';
			'before-interactive-callback': () => void;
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

// Run only after a valid submission. Each attempt needs a fresh, single-use token.
function verify(
	sitekey: string,
	container: HTMLElement,
	signal: AbortSignal,
	onInteractive: () => void,
) {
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
					size: container.clientWidth >= 300 ? 'flexible' : 'compact',
					theme:
						getComputedStyle(container).colorScheme === 'dark'
							? 'dark'
							: 'light',
					'before-interactive-callback': onInteractive,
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
			render();
			return;
		}
		script = document.createElement('script');
		script.src = turnstileScript;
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

export type SignupProgress = 'checking' | 'interactive' | 'sending';

export type SignupResult =
	'requested' | 'invalid' | 'verification' | 'limited' | 'failed';

export async function subscribe(
	sitekey: string | null,
	email: string,
	container: HTMLElement,
	signal: AbortSignal,
	progress: (state: SignupProgress) => void,
): Promise<SignupResult> {
	if (!sitekey) {
		return 'failed';
	}
	const token = await verify(sitekey, container, signal, () =>
		progress('interactive'),
	).catch(() => null);
	if (!token) {
		return 'verification';
	}

	progress('sending');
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
