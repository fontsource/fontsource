// Collect application logs, not a record for every CDN request.
export const workerObservability = {
	enabled: true,
	redactQueryString: true,
	logs: { enabled: true, invocationLogs: false },
	traces: { enabled: true, headSamplingRate: 0.001 },
} as const;
