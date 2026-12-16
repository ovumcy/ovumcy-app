const fs = require('fs');
const path = require('path');
const { withDangerousMod } = require('expo/config-plugins');

/**
 * Turns on Gradle dependency verification for the generated android/ tree:
 * every Maven artifact and its metadata must match the sha256 checksums in
 * plugins/gradle/verification-metadata.xml, or the build fails. Regenerate the
 * file with scripts/gradle-verification/gradle-verification-metadata.sh whenever
 * a native dependency changes (docs/security/gradle-dependency-verification.md).
 *
 * The Gradle distribution the wrapper downloads is pinned the same way: the
 * wrapper refuses a zip whose sha256 differs from `distributionSha256Sum`.
 * Prebuild fails on a distribution missing from the table below, so an Expo
 * upgrade that moves Gradle has to add its published checksum
 * (https://gradle.org/release-checksums/).
 */

const VERIFICATION_METADATA = ['plugins', 'gradle', 'verification-metadata.xml'];

const GRADLE_DISTRIBUTION_SHA256 = {
  'gradle-9.4.1-bin.zip': '2ab2958f2a1e51120c326cad6f385153bb11ee93b3c216c5fccebfdfbb7ec6cb',
};

async function copyVerificationMetadata(projectRoot, platformProjectRoot) {
  const target = path.join(platformProjectRoot, 'gradle', 'verification-metadata.xml');
  await fs.promises.mkdir(path.dirname(target), { recursive: true });
  await fs.promises.copyFile(path.join(projectRoot, ...VERIFICATION_METADATA), target);
}

function pinWrapperDistribution(properties) {
  const url = properties.match(/^distributionUrl=(.+)$/m)?.[1]?.trim();
  const zip = url?.split('/').pop();
  const sha256 = zip && Object.hasOwn(GRADLE_DISTRIBUTION_SHA256, zip) ? GRADLE_DISTRIBUTION_SHA256[zip] : undefined;
  if (!sha256) {
    throw new Error(
      `withGradleDependencyVerification: no pinned sha256 for the Gradle distribution ${url ?? '(none)'}; ` +
        'add it to GRADLE_DISTRIBUTION_SHA256 from https://gradle.org/release-checksums/',
    );
  }
  const line = `distributionSha256Sum=${sha256}`;
  return /^distributionSha256Sum=.*$/m.test(properties)
    ? properties.replace(/^distributionSha256Sum=.*$/m, line)
    : `${properties.replace(/\n*$/, '\n')}${line}\n`;
}

async function pinWrapperDistributionFile(platformProjectRoot) {
  const file = path.join(platformProjectRoot, 'gradle', 'wrapper', 'gradle-wrapper.properties');
  const properties = await fs.promises.readFile(file, 'utf8');
  await fs.promises.writeFile(file, pinWrapperDistribution(properties));
}

function withGradleDependencyVerification(config) {
  return withDangerousMod(config, [
    'android',
    async (cfg) => {
      await copyVerificationMetadata(cfg.modRequest.projectRoot, cfg.modRequest.platformProjectRoot);
      await pinWrapperDistributionFile(cfg.modRequest.platformProjectRoot);
      return cfg;
    },
  ]);
}

module.exports = withGradleDependencyVerification;
module.exports.copyVerificationMetadata = copyVerificationMetadata;
module.exports.pinWrapperDistribution = pinWrapperDistribution;
