import { listPublishedPackages } from '@fontsource-utils/api';
import { Button, Center, Flex, Loader, Text, Title } from '@mantine/core';
import { IconCircleCheck, IconHeart } from '@tabler/icons-react';
import { validateStrict } from 'compare-versions';
import { useEffect, useRef, useState } from 'react';
import type {
	HeadersFunction,
	LoaderFunctionArgs,
	MetaFunction,
} from 'react-router';
import { Link, redirect, useLoaderData } from 'react-router';
import invariant from 'tiny-invariant';

import { CarbonAd } from '@/components/CarbonAd';
import styles from '@/components/ErrorBoundary.module.css';
import classes from '@/styles/download.module.css';
import { apiOptions } from '@/utils/api.server';
import { cacheHeaders } from '@/utils/cache';
import { publishedDownloadQuery } from '@/utils/download';
import { logger } from '@/utils/errors.client';
import { loadFamilySources } from '@/utils/family-sources.server';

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
		const entry = (await listPublishedPackages(apiOptions(request.signal)))[id];
		const query = publishedDownloadQuery(entry);
		if (!query) {
			throw new Response('Font not found', { status: 404 });
		}
		return redirect(`${url.pathname}?${query}`);
	}
	for (const version of Object.values(versions)) {
		if (version !== undefined && !validateStrict(version)) {
			throw new Response('Invalid package version', { status: 400 });
		}
	}
	const family = await loadFamilySources(id, request.signal);
	return { family, versions };
};

export default function Download() {
	const { family, versions } = useLoaderData<typeof loader>();
	const [url, setUrl] = useState<string>();
	const [failed, setFailed] = useState(false);
	const link = useRef<HTMLAnchorElement>(null);
	useEffect(() => {
		const controller = new AbortController();
		let objectUrl: string | undefined;
		setUrl(undefined);
		setFailed(false);
		async function prepare() {
			const { createFamilyArchive } = await import('@/utils/family-download');
			const blob = await createFamilyArchive(
				family,
				versions,
				controller.signal,
			);
			if (!controller.signal.aborted) {
				objectUrl = URL.createObjectURL(blob);
				setUrl(objectUrl);
			}
		}
		void prepare().catch((error) => {
			if (!controller.signal.aborted) {
				setFailed(true);
				logger.error(error, { operation: 'family-archive' });
			}
		});
		return () => {
			controller.abort();
			if (objectUrl) {
				URL.revokeObjectURL(objectUrl);
			}
		};
	}, [family, versions]);
	useEffect(() => {
		if (url) {
			link.current?.click();
		}
	}, [url]);
	const isReady = Boolean(url);

	return (
		<Center className={styles.container}>
			<link
				rel="preconnect"
				href="https://api.fontsource.org"
				crossOrigin="anonymous"
			/>
			<link
				rel="preconnect"
				href="https://registry.npmjs.org"
				crossOrigin="anonymous"
			/>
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
						!failed && <Loader size={48} aria-hidden />
					)}
					<Title order={1} className={styles.title}>
						{failed
							? 'We couldn’t prepare your download'
							: isReady
								? 'Your download is ready'
								: 'Preparing your download'}
					</Title>
					{!failed && (
						<Text className={styles.description}>
							{isReady
								? `${family.family} should download automatically.`
								: 'Keep this tab open while we create your ZIP.'}
						</Text>
					)}
				</Flex>
				{failed && (
					<Button onClick={() => window.location.reload()}>Try again</Button>
				)}
				{url && (
					<>
						<Button
							component="a"
							size="md"
							ref={link}
							href={url}
							download={`${family.id}.zip`}
						>
							Download ZIP
						</Button>
						<p className={classes.support}>
							Help keep Fontsource free and open source.
							<Link to="/support">
								<IconHeart aria-hidden size={18} />
								Support Fontsource
							</Link>
						</p>
						<CarbonAd layout="horizontal" slotClassName={classes.sponsor} />
					</>
				)}
			</Flex>
		</Center>
	);
}
