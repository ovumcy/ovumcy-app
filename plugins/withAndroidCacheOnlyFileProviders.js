const { withDangerousMod } = require('expo/config-plugins');
const fs = require('fs');
const path = require('path');

/**
 * Narrows the two FileProviders the app ships (expo-sharing's and
 * expo-file-system's) from the app's whole files, cache and external storage
 * to the cache directory alone. The only files the app hands to another app
 * are exports written under the cache directory, so nothing wider is ever
 * needed. A resource in the app's own source set replaces the library resource
 * of the same name when the resources are merged, so the library manifests'
 * provider entries need no change.
 *
 * `android/` is gitignored, so this plugin is the committed source of truth.
 */

const PROVIDER_PATH_FILES = ['sharing_provider_paths', 'file_system_provider_paths'];

function buildProviderPathsXml() {
  return `<?xml version="1.0" encoding="utf-8"?>
<paths>
    <cache-path name="cached_expo_files" path="." />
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
module.exports.writeCacheOnlyProviderPaths = writeCacheOnlyProviderPaths;
