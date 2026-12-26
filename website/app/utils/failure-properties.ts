// The SDK adds campaign parameters before before_send. Keep only ingestion,
// symbolication and diagnostic fields for handled downloads and local font jobs.
const allowed = new Set([
	'token',
	'distinct_id',
	'$cookieless_mode',
	'$process_person_profile',
	'$lib',
	'$lib_version',
	'$browser',
	'$browser_version',
	'$os',
	'$os_version',
	'$device_type',
	'$exception_list',
	'$exception_level',
	'source',
	'operation',
	'reason',
]);

export function filterFailureProperties(properties: Record<string, unknown>) {
	for (const key of Object.keys(properties)) {
		if (!allowed.has(key)) {
			delete properties[key];
		}
	}
}
