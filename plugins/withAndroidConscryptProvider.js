const { withAppBuildGradle, withMainApplication } = require('expo/config-plugins');

/**
 * Bundles Conscrypt and installs it as the first JCA provider at app start, so
 * TLS from the app (OkHttp under expo/fetch) offers the hybrid post-quantum
 * key exchange X25519MLKEM768, which Conscrypt sends by default since 2.7.0.
 * The platform's own Conscrypt keeps that group behind a staged rollout flag.
 *
 * As the first provider it also becomes the default for the other JCA
 * services it offers (SecureRandom, ciphers, digests), all BoringSSL-backed
 * like the platform's own copy. It is built with provideTrustManager(false),
 * so it offers no TrustManagerFactory: trust decisions stay with the
 * platform's network security config provider (installed before
 * Application.onCreate), and the managed-host root pins of
 * withAndroidNetworkSecurityConfig still apply. A provider that also offered
 * TrustManagerFactory.PKIX would be picked first and bypass them.
 *
 * Debug builds also log the negotiated group of one handshake with the
 * managed host under the logcat tag OvumcyPqProbe (no request is sent; offline
 * it logs a handshake failure); release builds carry no probe. Connections a
 * ContentProvider opens before onCreate keep the platform provider. Conscrypt
 * patches arrive only with an app release: the release checklist in
 * docs/sync-trust-model.md tracks the bump.
 */

const CONSCRYPT_VERSION = '2.10.0';
const CONSCRYPT_DEPENDENCY = `implementation("org.conscrypt:conscrypt-android:${CONSCRYPT_VERSION}")`;
const CONSCRYPT_DEPENDENCY_PATTERN = /implementation\(?\s*["']org\.conscrypt:conscrypt-android:[^"']*["']\s*\)?/;
const PROBE_HOST = 'managed.ovumcy.cloud';
const MARKER = '// ovumcy-conscrypt-provider';

function addConscryptDependency(buildGradle) {
  if (CONSCRYPT_DEPENDENCY_PATTERN.test(buildGradle)) {
    // A reused android/ tree may carry an older version: replace it, so a
    // version bump never silently keeps the old copy.
    return buildGradle.replace(new RegExp(CONSCRYPT_DEPENDENCY_PATTERN.source, 'g'), CONSCRYPT_DEPENDENCY);
  }
  if (buildGradle.includes('org.conscrypt:conscrypt-android')) {
    throw new Error('withAndroidConscryptProvider: unrecognized conscrypt-android dependency in app/build.gradle');
  }
  const match = /^dependencies\s*\{\s*$/m.exec(buildGradle);
  if (!match) {
    throw new Error('withAndroidConscryptProvider: no top-level dependencies block in app/build.gradle');
  }
  const insertAt = match.index + match[0].length;
  return `${buildGradle.slice(0, insertAt)}\n    ${CONSCRYPT_DEPENDENCY}${buildGradle.slice(insertAt)}`;
}

const KOTLIN_IMPORTS = ['import java.security.Security', 'import org.conscrypt.Conscrypt'];

const KOTLIN_INSTALL = `    ${MARKER}
    val conscryptPosition = Security.insertProviderAt(
      Conscrypt.newProviderBuilder().provideTrustManager(false).build(),
      1,
    )
    if (conscryptPosition != 1) {
      android.util.Log.w("OvumcyPqProbe", "Conscrypt not installed first: " + conscryptPosition)
    }
    if (BuildConfig.DEBUG) {
      Thread {
        try {
          val context = javax.net.ssl.SSLContext.getInstance("TLS")
          context.init(null, null, null)
          val raw = java.net.Socket()
          raw.connect(java.net.InetSocketAddress("${PROBE_HOST}", 443), 5000)
          raw.soTimeout = 5000
          (context.socketFactory.createSocket(raw, "${PROBE_HOST}", 443, true) as javax.net.ssl.SSLSocket).use { socket ->
            socket.startHandshake()
            android.util.Log.i(
              "OvumcyPqProbe",
              "provider=" + context.provider.name + " group=" + Conscrypt.getGroupName(socket) +
                " protocol=" + socket.session.protocol,
            )
          }
        } catch (error: Throwable) {
          android.util.Log.w("OvumcyPqProbe", "handshake failed: " + error.javaClass.simpleName)
        }
      }.apply { isDaemon = true }.start()
    }
`;

function installConscryptProvider(mainApplication, language) {
  if (language !== 'kt') {
    throw new Error(`withAndroidConscryptProvider: MainApplication.${language} is not supported (Kotlin only)`);
  }
  if (mainApplication.includes(MARKER)) {
    return mainApplication;
  }
  let source = mainApplication;
  const packageLine = /^package [\w.]+\s*$/m.exec(source);
  if (!packageLine) {
    throw new Error('withAndroidConscryptProvider: MainApplication.kt has no package line');
  }
  const missingImports = KOTLIN_IMPORTS.filter((line) => !source.includes(line));
  if (missingImports.length > 0) {
    const at = packageLine.index + packageLine[0].length;
    source = `${source.slice(0, at)}\n\n${missingImports.join('\n')}${source.slice(at)}`;
  }
  const onCreate = /override fun onCreate\(\)\s*\{\s*\n/.exec(source);
  if (!onCreate) {
    throw new Error('withAndroidConscryptProvider: MainApplication.kt has no onCreate()');
  }
  const at = onCreate.index + onCreate[0].length;
  return `${source.slice(0, at)}${KOTLIN_INSTALL}${source.slice(at)}`;
}

function withAndroidConscryptProvider(config) {
  config = withAppBuildGradle(config, (gradleConfig) => {
    gradleConfig.modResults.contents = addConscryptDependency(gradleConfig.modResults.contents);
    return gradleConfig;
  });
  return withMainApplication(config, (appConfig) => {
    appConfig.modResults.contents = installConscryptProvider(
      appConfig.modResults.contents,
      appConfig.modResults.language
    );
    return appConfig;
  });
}

module.exports = withAndroidConscryptProvider;
module.exports.CONSCRYPT_VERSION = CONSCRYPT_VERSION;
module.exports.addConscryptDependency = addConscryptDependency;
module.exports.installConscryptProvider = installConscryptProvider;
