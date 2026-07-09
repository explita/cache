# Changelog

All notable changes to this project will be documented in this file.

## [0.2.0] - 2026-07-09

### Renamed

- `getAndDelete` → `pop` — shorter, matches well-known cache pattern.
- `slidingTtl` (config) → `touch` — consistent with the per-call option `get(key, { touch })`.
- `l1TtlSeconds` → `l1Ttl` — accepts string durations (`"1m"`, `"30s"`), so `Seconds` was misleading.
- `swr` (SetFnOpts) → `staleTtl` — self-documenting, no need to know the SWR acronym.
- `getMetrics()` / `resetMetrics()` → `metrics.get()` / `metrics.reset()` — cleaner namespace.

### Fixed

- **`cleanupInterval` default**: Was `60_000` (treated as 60,000 seconds by `parseWindow`, i.e. ~16.7h). Now `60` (seconds) = 1 minute.
- **`remember()` not populating L1 from L2**: Hybrid cache benefit was lost for `remember()`. Now mirrors `get()` behavior.
- **`mset` used raw config value**: Was passing `l1Ttl` string (e.g. `"1m"`) to stores instead of parsed seconds.

### Added

- **Local `parse` helper**: Deduplicates repeated `parseWindow` calls for config-level TTL values.

## [0.1.0] - 2026-04-15

### Added

- **Hybrid L1/L2 Architecture**: Implemented local memory caching as a high-speed layer above Redis.
- **Stale-While-Revalidate (SWR)**: Support for background cache refreshing via the `swr` option in `remember`.
- **Tag-Based Invalidation**: Group cache keys using tags for efficient bulk invalidation.
- **Event-Driven API**: Integrated `EventEmitter` into `CacheInstance` for real-time monitoring of cache events.
- **Custom Serialization**: Added support for custom `serializer` and `deserializer` hooks in `CacheConfig`.
- **Batch Operations**: Added high-performance `mget`, `mset`, and `mdel` methods.
- **Pattern Clearing**: Added `clear(pattern)` method using Redis `SCAN` for efficient bulk deletion.
- **Stampede Protection**: Built-in request collapsing to prevent duplicate fetches.
- **Modular Storage**: Refactored internal storage into standalone `MemoryStore` and `RedisStore` modules.
- **Type Safety**: Fully typed API with TypeScript.
- **Lifecycle Management**: Added `destroy()` method for clean shutdowns and interval clearing.
