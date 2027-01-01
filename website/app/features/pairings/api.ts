// Local development can use the API Worker before the endpoint is deployed.
export const pairingOptions =
	import.meta.env.DEV && import.meta.env.VITE_PAIRINGS_API
		? { baseUrl: import.meta.env.VITE_PAIRINGS_API }
		: {};
