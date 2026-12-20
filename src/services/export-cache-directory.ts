/**
 * Subdirectory of the cache where every export artifact (CSV/JSON, doctor PDF,
 * recovery phrase) is written before it is shared. The Android FileProviders
 * expose this subdirectory alone (`plugins/withAndroidCacheOnlyFileProviders.js`
 * writes the same name), so another app can be handed an export but never any
 * other cache entry. The boot sweep drops the whole directory.
 */
export const EXPORT_CACHE_SUBDIRECTORY = "exports";
