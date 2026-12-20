const { withAppBuildGradle } = require('expo/config-plugins');

/**
 * SF-0019: runs the sync / managed base-URL guard (scripts/verify-base-urls.mjs,
 * `--gradle-release`) before every Android release variant build, so a local
 * Gradle release build is checked too and not only an EAS build, where the
 * `eas-build-pre-install` hook runs with a build profile. The guard in this mode
 * treats an unset EAS_BUILD_PROFILE as guarded; only the development and local
 * profiles skip. `preReleaseBuild` is AGP's per-variant pre-build task for the
 * `release` variant, which every assembleRelease / bundleRelease depends on.
 */

const MARKER = '// ovumcy-release-base-url-guard';
const BLOCK = `
${MARKER}
tasks.register('verifyReleaseBaseUrls', Exec) {
    workingDir rootProject.projectDir.parentFile
    commandLine 'node', 'scripts/verify-base-urls.mjs', '--gradle-release'
}
tasks.configureEach { task ->
    if (task.name == 'preReleaseBuild') {
        task.dependsOn tasks.named('verifyReleaseBaseUrls')
    }
}
`;

function addReleaseBaseUrlGuard(buildGradle) {
  if (buildGradle.includes(MARKER)) return buildGradle;
  return `${buildGradle.replace(/\n*$/, '\n')}${BLOCK}`;
}

function withAndroidReleaseBaseUrlGuard(config) {
  return withAppBuildGradle(config, (gradleConfig) => {
    if (gradleConfig.modResults.language !== 'groovy') {
      throw new Error('withAndroidReleaseBaseUrlGuard: app/build.gradle must be Groovy');
    }
    gradleConfig.modResults.contents = addReleaseBaseUrlGuard(gradleConfig.modResults.contents);
    return gradleConfig;
  });
}

module.exports = withAndroidReleaseBaseUrlGuard;
module.exports.addReleaseBaseUrlGuard = addReleaseBaseUrlGuard;
