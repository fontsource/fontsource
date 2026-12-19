import { Button, VisuallyHidden } from '@mantine/core';
import { IconCheck, IconCopy, IconX } from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';

import classes from './CopyAction.module.css';
import { IconAction } from './IconAction';

type CopyValue = string | (() => string | Promise<string>);
type CopyFeedback = 'Copied' | 'Copy failed' | null;

export function useCopyFeedback() {
	const [feedback, setFeedback] = useState<CopyFeedback>(null);
	const attempt = useRef(0);
	const timer = useRef<number | undefined>(undefined);
	useEffect(
		() => () => {
			attempt.current++;
			window.clearTimeout(timer.current);
		},
		[],
	);
	async function copy(value: CopyValue) {
		const id = ++attempt.current;
		window.clearTimeout(timer.current);
		setFeedback(null);
		let result: CopyFeedback;
		try {
			const text = typeof value === 'function' ? value() : value;
			const content = typeof text === 'string' ? text : await text;
			if (id !== attempt.current) {
				return;
			}
			await navigator.clipboard.writeText(content);
			result = 'Copied';
		} catch {
			result = 'Copy failed';
		}
		if (id !== attempt.current) {
			return;
		}
		setFeedback(result);
		timer.current = window.setTimeout(
			() => setFeedback(null),
			result === 'Copied' ? 1500 : 3000,
		);
	}
	return {
		copy,
		feedback,
		copied: feedback === 'Copied',
		error: feedback === 'Copy failed',
	};
}

interface CopyProps {
	label: string;
	inline?: boolean;
	iconOnly?: boolean;
	className?: string;
}
export function CopyButton({
	label,
	inline,
	iconOnly,
	className,
	feedback,
	onClick,
}: CopyProps & { feedback: CopyFeedback; onClick: () => void }) {
	const Icon = feedback === 'Copied' ? IconCheck : feedback ? IconX : IconCopy;
	return (
		<>
			{iconOnly ? (
				<IconAction
					className={className}
					label={label}
					tooltip={feedback ?? label}
					onClick={onClick}
					variant="filled"
					size="md"
					icon={<Icon aria-hidden size={18} />}
				/>
			) : inline ? (
				<button
					type="button"
					className={`${classes.inline} ${className ?? ''}`}
					onClick={onClick}
				>
					{feedback ?? label}
				</button>
			) : (
				<Button
					variant="default"
					className={className}
					onClick={onClick}
					h="auto"
					mih="var(--fs-target-size)"
					styles={{
						label: {
							whiteSpace: 'normal',
							overflowWrap: 'anywhere',
							paddingBlock: 6,
						},
					}}
				>
					{feedback ?? label}
				</Button>
			)}
			<VisuallyHidden role="status">
				{feedback === 'Copy failed'
					? 'Copy failed. Select and copy the text manually.'
					: feedback}
			</VisuallyHidden>
		</>
	);
}
export function CopyAction({
	value,
	...props
}: CopyProps & { value: CopyValue }) {
	const { copy, feedback } = useCopyFeedback();
	return (
		<CopyButton {...props} feedback={feedback} onClick={() => copy(value)} />
	);
}
