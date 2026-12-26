import { hash } from 'node:crypto';

export const compareStrings = (left: string, right: string): number =>
	left < right ? -1 : left > right ? 1 : 0;

export const sha256 = (value: string | Uint8Array): string =>
	hash('sha256', value);
