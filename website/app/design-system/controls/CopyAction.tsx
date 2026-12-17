import { Button } from '@mantine/core';
import { useClipboard } from '@mantine/hooks';
import { useEffect, useEffectEvent } from 'react';

const feedbackDuration = 1500;

export function useCopyFeedback() {
	const clipboard = useClipboard({ timeout: feedbackDuration });
	const resetError = useEffectEvent(() => clipboard.reset());
	// Mantine clears successful copies, but leaves errors until the next write.
	useEffect(() => {
		if (!clipboard.error) {
			return;
		}
		const timer = window.setTimeout(() => resetError(), feedbackDuration);
		return () => window.clearTimeout(timer);
	}, [clipboard.error]);
	const feedback = clipboard.copied
		? 'Copied'
		: clipboard.error
			? 'Copy failed'
			: null;
	return {
		...clipboard,
		feedback,
		copy: (value: string) => {
			if (clipboard.error) {
				clipboard.reset();
			}
			clipboard.copy(value);
		},
	};
}

export function CopyAction({
	value,
	label,
	inline = false,
}: {
	value: string;
	label: string;
	inline?: boolean;
}) {
	const { copy, feedback } = useCopyFeedback();
	const text = <span aria-live="polite">{feedback ?? label}</span>;
	const onClick = () => copy(value);
	return inline ? (
		<button type="button" aria-label={label} onClick={onClick}>
			{text}
		</button>
	) : (
		<Button variant="default" aria-label={label} onClick={onClick}>
			{text}
		</Button>
	);
}
