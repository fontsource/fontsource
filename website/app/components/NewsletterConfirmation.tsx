import { Button } from '@mantine/core';
import { IconArrowRight } from '@tabler/icons-react';
import { Link } from 'react-router';

import { LetterStamp } from './NewsletterPage';
import classes from './NewsletterPage.module.css';

const messages = {
	ready: 'Get a roundup of fonts, tools, and typography every other Thursday.',
	pending: 'Confirming your subscription…',
	confirmed: 'You’re on the list! Look for the next issue in your inbox.',
	invalid: 'This link isn’t valid. Request a new one to subscribe.',
	failed: 'We couldn’t confirm. Try again in a few minutes.',
};

export type ConfirmationState = keyof typeof messages;

export function NewsletterConfirmation({
	state,
	onConfirm,
	latestIssue,
}: {
	state: ConfirmationState;
	onConfirm: () => void;
	latestIssue: number;
}) {
	const confirmed = state === 'confirmed';
	return (
		<header
			className={`${classes.page} ${classes.intro} ${classes.confirmation}`}
		>
			<LetterStamp />
			<h1>Fontsource Digest</h1>
			<p className={classes.lead} role="status">
				{messages[state]}
			</p>
			{confirmed || state === 'invalid' ? (
				<nav>
					<Link to={confirmed ? `/newsletter/${latestIssue}` : '/newsletter'}>
						{confirmed ? 'Read the latest issue' : 'Request a new link'}
						<IconArrowRight aria-hidden size={18} />
					</Link>
				</nav>
			) : (
				<Button
					size="lg"
					fz="1.125rem"
					loading={state === 'pending'}
					onClick={onConfirm}
				>
					{state === 'failed' ? 'Try again' : 'Confirm subscription'}
				</Button>
			)}
		</header>
	);
}
