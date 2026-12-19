const { withInfoPlist } = require('expo/config-plugins');

/**
 * Closes the iOS cleartext hole left by the Expo template, which ships
 * NSAppTransportSecurity.NSAllowsLocalNetworking = true: that key lets the app
 * send plain http to any LAN host, so a self-hosted password or bearer token
 * could cross the local network in the clear. Android refuses it; iOS now
 * matches.
 *
 * - NSAllowsLocalNetworking is always written false.
 * - The loopback dev hosts (localhost, 127.0.0.1) get an
 *   NSExceptionAllowsInsecureHTTPLoads exception only in a build made for an
 *   EAS profile in DEV_CLEARTEXT_PROFILES (a development client or the `local`
 *   stack). A release build for any other profile, or one made outside EAS,
 *   carries none. This mirrors withAndroidNetworkSecurityConfig.js, whose
 *   debug variant and `local` profile are the only cleartext exceptions
 *   (iOS has no per-variant plist, so the profile decides).
 *
 * Existing ATS keys are merged, never replaced wholesale.
 */

const DEV_CLEARTEXT_HOSTS = ['localhost', '127.0.0.1'];
const DEV_CLEARTEXT_PROFILES = ['local', 'development'];

function applyLocalCleartextPolicy(infoPlist, env) {
  const ats = { ...(infoPlist.NSAppTransportSecurity ?? {}) };
  ats.NSAllowsLocalNetworking = false;
  const exceptions = { ...(ats.NSExceptionDomains ?? {}) };
  for (const host of DEV_CLEARTEXT_HOSTS) {
    delete exceptions[host];
  }
  if (DEV_CLEARTEXT_PROFILES.includes(env.EAS_BUILD_PROFILE)) {
    for (const host of DEV_CLEARTEXT_HOSTS) {
      exceptions[host] = {
        NSExceptionAllowsInsecureHTTPLoads: true,
        NSIncludesSubdomains: false,
      };
    }
  }
  if (Object.keys(exceptions).length > 0) {
    ats.NSExceptionDomains = exceptions;
  } else {
    delete ats.NSExceptionDomains;
  }
  return { ...infoPlist, NSAppTransportSecurity: ats };
}

function withIosLocalCleartext(config) {
  return withInfoPlist(config, (config) => {
    config.modResults = applyLocalCleartextPolicy(config.modResults, process.env);
    return config;
  });
}

module.exports = withIosLocalCleartext;
module.exports.applyLocalCleartextPolicy = applyLocalCleartextPolicy;
