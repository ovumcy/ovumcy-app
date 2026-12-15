const fs = require('fs');
const path = require('path');
const { withDangerousMod } = require('expo/config-plugins');

/**
 * Turns on Gradle dependency verification for the generated android/ tree:
 * every Maven artifact and its metadata must match the sha256 checksums in
 * plugins/gradle/verification-metadata.xml, or the build fails. Regenerate the
 * file with scripts/gradle-verification/gradle-verification-metadata.sh whenever
 * a native dependency changes (docs/security/gradle-dependency-verification.md).
 */

const VERIFICATION_METADATA = ['plugins', 'gradle', 'verification-metadata.xml'];

async function copyVerificationMetadata(projectRoot, platformProjectRoot) {
  const target = path.join(platformProjectRoot, 'gradle', 'verification-metadata.xml');
  await fs.promises.mkdir(path.dirname(target), { recursive: true });
  await fs.promises.copyFile(path.join(projectRoot, ...VERIFICATION_METADATA), target);
}

function withGradleDependencyVerification(config) {
  return withDangerousMod(config, [
    'android',
    async (cfg) => {
      await copyVerificationMetadata(cfg.modRequest.projectRoot, cfg.modRequest.platformProjectRoot);
      return cfg;
    },
  ]);
}

module.exports = withGradleDependencyVerification;
module.exports.copyVerificationMetadata = copyVerificationMetadata;
