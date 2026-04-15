# Changelog

All notable changes to this project will be documented in this file.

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
