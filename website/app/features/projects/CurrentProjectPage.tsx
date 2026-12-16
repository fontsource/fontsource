import { useValue } from '@legendapp/state/react';
import { Button, Group, Modal, Text } from '@mantine/core';
import { useEffect, useRef, useState } from 'react';
import { Link, useFetcher } from 'react-router';

import { AddFontSetToCollectionMenu } from '@/features/collections/AddToCollectionMenu';
import { triggerBlobDownload } from '@/utils/download';
import { formatFontLabel } from '@/utils/font-labels';
import classes from './CurrentProjectPage.module.css';
import { useCurrentProjectStore } from './CurrentProjectProvider';
import { createFontSetArchive, FontSetArchiveError } from './downloadFontSet';
import { FontSetFamilyRow } from './FontSetFamilyRow';
import { FontSetOutput, type ZipDownloadState } from './FontSetOutput';
import type { ResolvedFontSetFamily } from './model';

interface FontSetItemsResponse {
	requestId: string;
	items: ResolvedFontSetFamily[];
	failedIds: string[];
	error?: string;
}

interface RemovedFontSetItem {
	familyId: string;
	family: string;
}

const CurrentProjectPage = () => {
	const store = useCurrentProjectStore();
	const itemFetcher = useFetcher<FontSetItemsResponse>();
	const ready = useValue(store.ready$);
	const storageUnavailable = useValue(store.storageUnavailable$);
	const savedItems = useValue(store.getItems);
	const savedFamilyIds = savedItems.map((item) => item.familyId);
	const savedFamilySignature = savedFamilyIds.join(',');
	const [reloadVersion, setReloadVersion] = useState(0);
	const requestId = `${savedFamilySignature}:${reloadVersion}`;
	const loadedResponse =
		itemFetcher.data?.requestId === requestId ? itemFetcher.data : undefined;
	const loadedItems = new Map(
		(itemFetcher.data?.items ?? []).map((item) => [item.familyId, item]),
	);
	const items = savedFamilyIds.flatMap((familyId) => {
		const item = loadedItems.get(familyId);
		return item ? [item] : [];
	});
	const fontSetLoading =
		ready &&
		savedItems.length > 0 &&
		(!loadedResponse || itemFetcher.state !== 'idle');
	const outputsReady =
		!fontSetLoading &&
		Boolean(loadedResponse) &&
		!loadedResponse?.error &&
		loadedResponse?.failedIds.length === 0 &&
		items.length > 0 &&
		items.length === savedItems.length;
	const [removedItem, setRemovedItem] = useState<RemovedFontSetItem>();
	const [clearConfirmationOpen, setClearConfirmationOpen] = useState(false);
	const [zipDownloadState, setZipDownloadState] =
		useState<ZipDownloadState>('idle');
	const [zipProgress, setZipProgress] = useState(0);
	const [zipError, setZipError] = useState<string>();
	const zipAbortController = useRef<AbortController | undefined>(undefined);
	const zipBusy = zipDownloadState === 'preparing';
	const collectionFonts = items.map((item) => ({
		id: item.familyId,
		family: item.family,
	}));
	const downloadZip = async () => {
		if (!outputsReady || zipBusy) {
			return;
		}
		const controller = new AbortController();
		zipAbortController.current = controller;
		setZipDownloadState('preparing');
		setZipProgress(0);
		setZipError(undefined);

		try {
			const archive = await createFontSetArchive(items, setZipProgress, {
				signal: controller.signal,
			});
			triggerBlobDownload('fontsource-font-set.zip', archive);
			setZipDownloadState('success');
		} catch (error) {
			if (controller.signal.aborted) {
				setZipDownloadState('idle');
				return;
			}
			setZipError(
				error instanceof FontSetArchiveError && error.code === 'too-large'
					? 'This font set is too large to download all at once. Download each family separately.'
					: 'Couldn’t download your font set. Check your connection and try again.',
			);
			setZipDownloadState('error');
		} finally {
			if (zipAbortController.current === controller) {
				zipAbortController.current = undefined;
			}
		}
	};

	useEffect(() => () => zipAbortController.current?.abort(), []);

	useEffect(() => {
		if (!ready || !savedFamilySignature) {
			return;
		}

		const formData = new FormData();
		formData.set('requestId', requestId);
		for (const familyId of savedFamilySignature.split(',')) {
			formData.append('fontId', familyId);
		}
		// React Router tracks completion and errors through the fetcher.
		void itemFetcher.submit(formData, {
			action: '/resources/font-set-items',
			method: 'post',
		});
	}, [itemFetcher.submit, ready, requestId, savedFamilySignature]);

	const clearProject = () => {
		if (zipBusy) {
			return;
		}
		store.clear();
		setRemovedItem(undefined);
		setClearConfirmationOpen(false);
	};

	const removeItem = (item: RemovedFontSetItem) => {
		if (zipBusy) {
			return;
		}
		store.removeItem(item.familyId);
		setRemovedItem(item);
	};

	const undoRemove = () => {
		if (!removedItem) {
			return;
		}
		setReloadVersion((current) => current + 1);
		store.addFamilies([removedItem.familyId]);
		setRemovedItem(undefined);
	};

	return (
		<div className={classes.page}>
			<header className={classes.intro}>
				<h1>
					Font set
					{ready && savedItems.length > 0 && <span>{savedItems.length}</span>}
				</h1>
				{savedItems.length > 0 && (
					<Group gap="xs" className={classes.utilities}>
						<Button component={Link} to="/" variant="subtle">
							Browse fonts
						</Button>
						<AddFontSetToCollectionMenu
							fonts={outputsReady ? collectionFonts : []}
						/>
						<Button
							variant="subtle"
							color="gray"
							disabled={zipBusy}
							onClick={() => setClearConfirmationOpen(true)}
						>
							Clear font set
						</Button>
					</Group>
				)}
			</header>

			{removedItem && (
				<div className={classes.notice} role="status">
					<span>{removedItem.family} removed.</span>
					<Button variant="subtle" disabled={zipBusy} onClick={undoRemove}>
						Undo
					</Button>
					<Button
						variant="subtle"
						color="gray"
						onClick={() => setRemovedItem(undefined)}
					>
						Dismiss
					</Button>
				</div>
			)}

			{!ready ? (
				<p role="status">Loading your font set…</p>
			) : savedItems.length === 0 ? (
				<section className={classes.empty}>
					<h2>Your font set is empty</h2>
					<p>
						Add fonts as you browse.
						{!storageUnavailable && ' Your selection is saved in this browser.'}
					</p>
					<Button component={Link} to="/">
						Browse fonts
					</Button>
				</section>
			) : (
				<>
					<FontSetOutput
						{...{
							items,
							outputsReady,
							downloadZip,
							zipDownloadState,
							zipProgress,
							zipError,
						}}
					/>
					{fontSetLoading ? (
						<p role="status">Loading font details…</p>
					) : (
						!outputsReady && (
							<div className={classes.notice} role="alert">
								<span>
									{loadedResponse?.error ??
										'Some fonts couldn’t load. Try again or remove them to continue.'}
								</span>
								<Button
									variant="subtle"
									onClick={() => setReloadVersion((current) => current + 1)}
								>
									Try again
								</Button>
							</div>
						)
					)}
					<section className={classes.fonts} aria-label="Selected fonts">
						{savedFamilyIds.map((familyId) => {
							const item = loadedItems.get(familyId);
							if (item) {
								return (
									<FontSetFamilyRow
										key={familyId}
										busy={zipBusy}
										item={item}
										onRemove={() => removeItem(item)}
									/>
								);
							}
							const family = formatFontLabel(familyId);
							return (
								<article className={classes.unavailableFontRow} key={familyId}>
									<div>
										<h2>
											<Link to={`/fonts/${familyId}`}>{family}</Link>
										</h2>
										<p>
											{fontSetLoading
												? 'Loading font details…'
												: 'Font details unavailable.'}
										</p>
									</div>
									<Button
										variant="subtle"
										color="gray"
										disabled={zipBusy}
										aria-label={`Remove ${family} from font set`}
										onClick={() => removeItem({ familyId, family })}
									>
										Remove
									</Button>
								</article>
							);
						})}
					</section>
				</>
			)}

			<Modal
				centered
				onClose={() => setClearConfirmationOpen(false)}
				opened={clearConfirmationOpen}
				size="sm"
				title="Clear your font set?"
			>
				<Text c="dimmed" fz="sm">
					Remove{' '}
					{savedItems.length === 1
						? '1 family'
						: `all ${savedItems.length} families`}{' '}
					from your set? Your collections and downloaded files won’t be
					affected.
				</Text>
				<Group justify="flex-end" mt="xl">
					<Button
						variant="subtle"
						onClick={() => setClearConfirmationOpen(false)}
					>
						Cancel
					</Button>
					<Button color="red" disabled={zipBusy} onClick={clearProject}>
						Clear font set
					</Button>
				</Group>
			</Modal>
		</div>
	);
};

export { CurrentProjectPage };
