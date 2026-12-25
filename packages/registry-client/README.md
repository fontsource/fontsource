# @fontsource-utils/registry-client

Private Node transport for registry inputs. `fetchRegistryInput(urlOrRequest, { signal, redirect })` returns a Fetch response, including unsuccessful HTTP statuses. It bounds retries and body reads. A 429 pauses concurrent reads from the same origin for Fontsource and npm. The publisher shares `npmCooldown` with reads from `npmOrigin`.

`isTransientRegistryError(error)` classifies network, timeout and retryable SDK errors. Callers own revision, identity and content checks. The generated API client has no retry policy of its own.
