// Error names are writable and, like messages and causes, can contain user data.
export function safeErrorType(error: unknown) {
	if (error instanceof TypeError) {
		return 'TypeError';
	}
	if (error instanceof RangeError) {
		return 'RangeError';
	}
	if (error instanceof SyntaxError) {
		return 'SyntaxError';
	}
	if (error instanceof DOMException) {
		return 'DOMException';
	}
	return error instanceof Error ? 'Error' : 'unknown';
}
