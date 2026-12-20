const { withDangerousMod } = require('expo/config-plugins');
const fs = require('fs');
const path = require('path');

/**
 * Narrows the two FileProviders the app ships (expo-sharing's and
 * expo-file-system's) from the app's whole files, cache and external storage
 * to the `exports/` subdirectory of the cache alone. The only files the app
 * hands to another app are exports written there, so nothing wider is ever
 * needed: no other cache entry can be named in a content URI. A resource in the app's own source set replaces the library resource
 * of the same name when the resources are merged, so the library manifests'
 * provider entries need no change.
 *
 * `android/` is gitignored, so this plugin is the committed source of truth.
 */

// Must equal EXPORT_CACHE_SUBDIRECTORY in src/services/export-cache-directory.ts
// (a test compares the two).
const EXPORT_SUBDIRECTORY = 'exports';
const PROVIDER_PATH_FILES = ['sharing_provider_paths', 'file_system_provider_paths'];

function buildProviderPathsXml() {
  return `<?xml version="1.0" encoding="utf-8"?>
<paths>
    <cache-path name="exported_files" path="${EXPORT_SUBDIRECTORY}/" />
</paths>
`;
}

async function writeCacheOnlyProviderPaths(platformProjectRoot) {
  const xmlDir = path.join(platformProjectRoot, 'app', 'src', 'main', 'res', 'xml');
  await fs.promises.mkdir(xmlDir, { recursive: true });
  for (const name of PROVIDER_PATH_FILES) {
    await fs.promises.writeFile(path.join(xmlDir, `${name}.xml`), buildProviderPathsXml(), 'utf8');
  }
}

function withAndroidCacheOnlyFileProviders(config) {
  return withDangerousMod(config, [
    'android',
    async (config) => {
      await writeCacheOnlyProviderPaths(config.modRequest.platformProjectRoot);
      return config;
    },
  ]);
}

module.exports = withAndroidCacheOnlyFileProviders;
module.exports.PROVIDER_PATH_FILES = PROVIDER_PATH_FILES;
module.exports.EXPORT_SUBDIRECTORY = EXPORT_SUBDIRECTORY;
module.exports.writeCacheOnlyProviderPaths = writeCacheOnlyProviderPaths;
