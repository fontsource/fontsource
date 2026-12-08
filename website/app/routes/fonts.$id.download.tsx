import { env } from 'cloudflare:workers';
import { Button, Center, Flex, Loader, Text, Title } from '@mantine/core';
import { IconCircleCheck } from '@tabler/icons-react';
import { useEffect, useRef } from 'react';
import type {
	HeadersFunction,
	LoaderFunctionArgs,
	MetaFunction,
} from 'react-router';
import { redirect, useLoaderData, useRevalidator } from 'react-router';
import invariant from 'tiny-invariant';

import { CarbonAd } from '@/components/CarbonAd';
import styles from '@/components/ErrorBoundary.module.css';
import { listPublishedPackages } from '@/generated/api';
import classes from '@/styles/download.module.css';
import { throwApiResponseError } from '@/utils/api.server';
import { cacheHeaders } from '@/utils/cache';
import { publishedDownloadQuery } from '@/utils/download';

export const meta: MetaFunction = () => [
	{ title: 'Preparing Download | Fontsource' },
	{ name: 'robots', content: 'noindex, nofollow' },
];

export const headers: HeadersFunction = () => cacheHeaders.noStore;

export const loader = async ({ params, request }: LoaderFunctionArgs) => {
	const { id } = params;
	invariant(id, 'Missing font ID!');

	const url = new URL(request.url);
	const versions = {
		static: url.searchParams.get('static') ?? undefined,
		variable: url.searchParams.get('variable') ?? undefined,
	};
	if (!versions.static && !versions.variable) {
		const entry = (await listPublishedPackages({ signal: request.signal }))[id];
		if (!entry) {
			throw new Response('Font not found', { status: 404 });
		}
		return redirect(`${url.pathname}?${publishedDownloadQuery(entry)}`);
	}
	const downloadUrl = `https://api.fontsource.org/v1/download/${encodeURIComponent(id)}?${publishedDownloadQuery(versions)}`;
	const response = await env.API.fetch(downloadUrl, { signal: request.signal });

	if (response.status === 202) {
		await response.body?.cancel();
		return {
			state: 'building' as const,
			retryAfter: Number(response.headers.get('Retry-After')) || 3,
		};
	}

	if (!response.ok) {
		await throwApiResponseError(response, downloadUrl);
	}
	await response.body?.cancel();

	const redirectUrl = new URL(downloadUrl);
	const etag = response.headers.get('ETag');
	if (etag) {
		redirectUrl.searchParams.set('etag', etag);
	}

	return { state: 'ready' as const, downloadUrl: redirectUrl.toString() };
};

export default function Download() {
	const download = useLoaderData<typeof loader>();
	const { revalidate, state } = useRevalidator();
	const startedDownload = useRef(false);

	useEffect(() => {
		if (download.state === 'ready') {
			if (startedDownload.current) {
				return;
			}

			startedDownload.current = true;
			window.location.replace(download.downloadUrl);
			return;
		}

		if (state !== 'idle') {
			return;
		}

		const timeout = setTimeout(() => {
			void revalidate();
		}, download.retryAfter * 1000);

		return () => clearTimeout(timeout);
	}, [download, revalidate, state]);

	const isReady = download.state === 'ready';

	return (
		<Center className={styles.container}>
			<Flex
				align="center"
				className={`${styles.content} ${classes.content}`}
				direction="column"
			>
				<Flex
					align="center"
					className={styles.errorInfo}
					direction="column"
					role="status"
				>
					{isReady ? (
						<IconCircleCheck
							aria-hidden
							color="var(--mantine-color-green-6)"
							size={56}
							stroke={1.75}
						/>
					) : (
						<Loader size={48} aria-hidden />
					)}
					<Title order={1} className={styles.title}>
						{isReady ? 'Your download is ready' : 'Preparing your download'}
					</Title>
					<Text className={styles.description}>
						{isReady
							? 'Your download should start automatically. If it does not, use the button below.'
							: 'New font versions can take up to a minute to prepare. You can keep browsing in the original tab.'}
					</Text>
				</Flex>
				{isReady && (
					<Button component="a" href={download.downloadUrl}>
						Download
					</Button>
				)}
				{isReady && (
					<CarbonAd layout="horizontal" slotClassName={classes.sponsor} />
				)}
			</Flex>
		</Center>
	);
}
