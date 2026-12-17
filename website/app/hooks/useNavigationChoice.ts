import { useSearchParams } from 'react-router';

export function useNavigationChoice<Key extends string>(
	defaults: Record<Key, string>,
	options?: { state: unknown; flushSync: boolean },
) {
	const [searchParams, setSearchParams] = useSearchParams();
	const setNavigationChoice = (parameter: Key, value: string) => {
		const next = new URLSearchParams(searchParams);
		if (value === defaults[parameter]) {
			next.delete(parameter);
		} else {
			next.set(parameter, value);
		}
		setSearchParams(next, { ...options, preventScrollReset: true });
	};
	return { searchParams, setNavigationChoice };
}
