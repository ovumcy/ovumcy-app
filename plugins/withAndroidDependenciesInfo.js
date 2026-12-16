const { withAppBuildGradle } = require('expo/config-plugins');

/**
 * Keeps the Android Gradle Plugin's dependency report out of the APK and in
 * the App Bundle. AGP writes that report into the APK Signing Block encrypted
 * to a Google key with a fresh ephemeral key per build, so two builds of one
 * commit would differ in that block and nowhere else; only Google can read it,
 * and Play reads the plain copy the bundle carries under BUNDLE-METADATA/.
 * docs/security/reproducible-builds.md.
 */

const MARKER = '// ovumcy-dependencies-info';
const BLOCK = `
${MARKER}
android {
    dependenciesInfo {
        includeInApk = false
        includeInBundle = true
    }
}
`;

function setDependenciesInfo(buildGradle) {
  if (buildGradle.includes(MARKER)) return buildGradle;
  if (/\bdependenciesInfo\b/.test(buildGradle)) {
    throw new Error('withAndroidDependenciesInfo: app/build.gradle already configures dependenciesInfo');
  }
  return `${buildGradle.replace(/\n*$/, '\n')}${BLOCK}`;
}

function withAndroidDependenciesInfo(config) {
  return withAppBuildGradle(config, (gradleConfig) => {
    if (gradleConfig.modResults.language !== 'groovy') {
      throw new Error('withAndroidDependenciesInfo: app/build.gradle must be Groovy');
    }
    gradleConfig.modResults.contents = setDependenciesInfo(gradleConfig.modResults.contents);
    return gradleConfig;
  });
}

module.exports = withAndroidDependenciesInfo;
module.exports.setDependenciesInfo = setDependenciesInfo;
