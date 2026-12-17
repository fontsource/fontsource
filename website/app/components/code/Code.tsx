import '@mantine/code-highlight/styles.css';

import {
	CodeHighlightAdapterProvider,
	CodeHighlight as MantineCodeHighlight,
} from '@mantine/code-highlight';
import {
	ActionIcon,
	type CodeProps,
	Group,
	Code as MantineCode,
	Text,
	Tooltip,
	VisuallyHidden,
} from '@mantine/core';
import { IconCheck } from '@tabler/icons-react';
import cx from 'clsx';
import {
	type ComponentProps,
	isValidElement,
	type ReactNode,
	useRef,
} from 'react';

import { IconCopy } from '@/components/icons';
import { useCopyFeedback } from '@/design-system/controls/CopyAction';
import classes from './Code.module.css';
import {
	codeHighlightAdapter,
	displayLanguage,
	highlightLanguage,
} from './highlight';

interface CodeWrapperProps {
	children: ReactNode;
	language?: string;
	code: string | (() => string);
}

export const CodeWrapper = ({ children, language, code }: CodeWrapperProps) => {
	const clipboard = useCopyFeedback();
	const copyLabel = clipboard.feedback ?? 'Copy code';
	const copyStatus = clipboard.copied
		? 'Code copied to clipboard.'
		: clipboard.error
			? 'Could not copy code. Select and copy it manually.'
			: '';

	return (
		<figure className={classes.root} translate="no">
			<VisuallyHidden aria-live="polite">{copyStatus}</VisuallyHidden>
			<span className={classes.dots} aria-hidden="true" />
			{children}
			<Group gap={0} className={classes.tools} component="figcaption">
				{language ? (
					<div className={classes.language}>
						<Text component="span" fw={400} fz={13}>
							{displayLanguage(language)}
						</Text>
					</div>
				) : null}
				<Tooltip label={copyLabel} withArrow arrowSize={6} offset={6}>
					<ActionIcon
						className={classes.copy}
						aria-label={copyLabel}
						onClick={() => {
							clipboard.copy(typeof code === 'string' ? code : code());
						}}
					>
						{clipboard.copied ? (
							<IconCheck aria-hidden color="white" size={18} />
						) : (
							<IconCopy aria-hidden="true" stroke="white" />
						)}
					</ActionIcon>
				</Tooltip>
			</Group>
		</figure>
	);
};

interface CodeHighlightProps {
	code: string;
	language: string;
}

export const CodeHighlight = ({ code, language }: CodeHighlightProps) => (
	<CodeHighlightAdapterProvider adapter={codeHighlightAdapter}>
		<MantineCodeHighlight
			className={classes.highlight}
			attributes={{ pre: { tabIndex: 0 } }}
			classNames={{
				pre: classes.code,
				scrollarea: classes.scrollarea,
			}}
			code={code}
			language={highlightLanguage(language)}
			withCopyButton={false}
		/>
	</CodeHighlightAdapterProvider>
);

type CodePreProps = ComponentProps<'pre'> & {
	icon?: string;
};

export const CodePre = ({
	children,
	className,
	icon: _icon,
	...props
}: CodePreProps) => {
	const preRef = useRef<HTMLPreElement>(null);
	const codeProps = isValidElement<ComponentProps<'code'>>(children)
		? children.props
		: { children };
	const language = codeProps.className?.match(/(?:^|\s)language-(\S+)/)?.[1];

	// Fumadocs emits highlighted HTML, not necessarily React text children.
	return (
		<CodeWrapper
			language={language}
			code={() => preRef.current?.textContent ?? ''}
		>
			<pre
				{...props}
				ref={preRef}
				className={cx(classes.code, className)}
				// biome-ignore lint/a11y/noNoninteractiveTabindex: Allow keyboard scrolling of wide examples.
				tabIndex={0}
			>
				<code {...codeProps} />
			</pre>
		</CodeWrapper>
	);
};

export const CodeMdx = (props: CodeProps) => (
	<MantineCode className={classes['inline-code']} {...props} />
);
