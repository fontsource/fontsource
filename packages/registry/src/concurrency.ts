import fastq from 'fastq';

// Stop pending work on failure, but drain active writes before staging cleanup.
export async function forEachConcurrent<T>(
	items: readonly T[],
	processItem: (item: T) => Promise<void>,
	concurrency = 6,
) {
	const queue = fastq.promise(async (item: T) => {
		try {
			await processItem(item);
		} catch (error) {
			queue.abort();
			throw error;
		}
	}, concurrency);
	// Enqueue before invoking a worker that could throw synchronously.
	queue.pause();
	const jobs = items.map((item) => queue.push(item));
	queue.resume();
	// FIFO puts any aborted work after the first failed input.
	const results = await Promise.allSettled(jobs);
	const failure = results.find((result) => result.status === 'rejected');
	if (failure) {
		throw failure.reason;
	}
}
