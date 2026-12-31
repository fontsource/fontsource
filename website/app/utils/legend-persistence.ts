import type { Change, ObservableParam } from '@legendapp/state';
import { ObservablePersistLocalStorage } from '@legendapp/state/persist-plugins/local-storage';
import { type PersistMetadata, syncObservable } from '@legendapp/state/sync';

import {
	readStoredValue,
	type StoredValueSchema,
} from '@/utils/browser-storage';

class FailSafeLocalStorage extends ObservablePersistLocalStorage {
	private failed = false;

	private readonly onError: () => void;

	constructor(onError: () => void) {
		super();
		this.onError = onError;
	}

	private write(action: () => void) {
		if (this.failed) {
			return;
		}

		try {
			action();
		} catch {
			this.failed = true;
			this.onError();
		}
	}

	override set(table: string, changes: Change[]) {
		this.write(() => super.set(table, changes));
	}

	override setMetadata(table: string, metadata: PersistMetadata) {
		this.write(() => super.setMetadata(table, metadata));
	}

	override deleteTable(table: string) {
		this.write(() => super.deleteTable(table));
		return undefined;
	}

	override deleteMetadata(table: string) {
		this.write(() => super.deleteMetadata(table));
	}
}

interface ValidatedLocalStorageOptions<T> {
	key: string;
	schema: StoredValueSchema<T>;
	state$: ObservableParam<T>;
	ready$: ObservableParam<boolean>;
	onUnavailable: () => void;
}

const syncValidatedLocalStorage = <T>({
	key,
	schema,
	state$,
	ready$,
	onUnavailable,
}: ValidatedLocalStorageOptions<T>) => {
	const fail = () => {
		onUnavailable();
		ready$.set(true);
	};
	let storage: Storage;
	try {
		// Browser policies can block access to localStorage itself.
		storage = localStorage;
	} catch {
		fail();
		return;
	}
	const stored = readStoredValue(storage, key, schema);

	if (stored.status === 'unavailable') {
		fail();
		return;
	}

	if (stored.status === 'invalid') {
		try {
			storage.removeItem(key);
		} catch {
			fail();
			return;
		}
	}

	try {
		if (stored.status === 'valid') {
			state$.set(stored.value);
			storage.setItem(key, JSON.stringify(stored.value));
		}
		syncObservable(state$, {
			persist: {
				name: key,
				plugin: new FailSafeLocalStorage(onUnavailable),
			},
		});
	} catch {
		fail();
	}
};

export { syncValidatedLocalStorage };
