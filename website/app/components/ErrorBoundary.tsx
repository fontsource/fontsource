import { Button, Center, Flex, Stack, Text, Title } from '@mantine/core';
import { IconBrandGithub } from '@tabler/icons-react';
import {
	isRouteErrorResponse,
	Link,
	useParams,
	useRouteError,
} from 'react-router';

import styles from './ErrorBoundary.module.css';

export function ErrorBoundary() {
	const error = useRouteError();
	const { id } = useParams();
	const invalidVersion =
		isRouteErrorResponse(error) &&
		error.status === 400 &&
		error.data === 'Invalid package version';
	const isNotFound = isRouteErrorResponse(error) && error.status === 404;

	let status = 500;
	let title = 'Something went wrong';
	let description = 'Try reloading the page.';

	if (isRouteErrorResponse(error)) {
		status = error.status;
		if (isNotFound) {
			title = 'Page not found';
			description = 'Check the address or browse the font library.';
		} else if (invalidVersion) {
			title = 'Invalid font version';
			description =
				'Choose a download from the font’s page to get the current version.';
		} else if (status === 502) {
			title = 'Couldn’t load this page';
			description =
				'A service Fontsource relies on isn’t responding. Try again in a moment.';
		} else if (status === 503) {
			title = 'Temporarily unavailable';
			description = 'Try again in a moment.';
		} else if (status >= 400 && status < 500) {
			title = 'Couldn’t open this page';
			description = 'Check the address and try again.';
		}
	}

	const retry = () => {
		window.location.reload();
	};

	return (
		<Center className={styles.container}>
			<Flex align="center" className={styles.content} direction="column">
				<Flex align="center" className={styles.errorInfo} direction="column">
					<Text className={styles.statusCode}>{status}</Text>
					<Title order={1} className={styles.title}>
						{title}
					</Title>
					<Text className={styles.description}>{description}</Text>
				</Flex>

				<Stack className={styles.actions} gap={12}>
					{isNotFound || invalidVersion ? (
						<Button
							component={Link}
							to={
								invalidVersion && id
									? `/fonts/${encodeURIComponent(id)}/use`
									: '/'
							}
							size="md"
							fullWidth
							className={styles.primaryButton}
						>
							{invalidVersion && id ? 'View font downloads' : 'Browse fonts'}
						</Button>
					) : (
						<Button
							type="button"
							onClick={retry}
							size="md"
							fullWidth
							className={styles.primaryButton}
						>
							Reload page
						</Button>
					)}
					<Button
						component="a"
						href="https://github.com/fontsource/fontsource/issues/new"
						variant="outline"
						size="md"
						leftSection={<IconBrandGithub aria-hidden size={16} stroke={1.8} />}
						target="_blank"
						rel="noopener noreferrer"
						fullWidth
						className={styles.outlineButton}
					>
						Report issue
					</Button>
				</Stack>

				{process.env.NODE_ENV === 'development' && error instanceof Error && (
					<div className={styles.devError}>
						<Text className={styles.devErrorTitle}>Development Error</Text>
						<Text className={styles.devErrorContent}>{error.stack}</Text>
					</div>
				)}
			</Flex>
		</Center>
	);
}
