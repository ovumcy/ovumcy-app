const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins');

/**
 * Removes the push-messaging components that expo-notifications pulls in through
 * Firebase Cloud Messaging. The app schedules local notifications only and never
 * requests a push token, so these components are unconfigured attack surface:
 * an exported broadcast receiver, a content provider that initialises Firebase at
 * process start, and the transport scheduler services. Each is marked
 * tools:node="remove" so the manifest merge drops it from the release APK.
 *
 * Kept on purpose: expo-notifications' NotificationsService receiver (scheduled
 * notifications are rebuilt from it after a reboot or an app update), its
 * NotificationForwarderActivity, and the RECEIVE_BOOT_COMPLETED and
 * POST_NOTIFICATIONS permissions. Only the Firebase-facing entry points go.
 */

const TOOLS_NAMESPACE = 'http://schemas.android.com/tools';

const REMOVED_COMPONENTS = {
  service: [
    'expo.modules.notifications.service.ExpoFirebaseMessagingService',
    'com.google.firebase.messaging.FirebaseMessagingService',
    'com.google.firebase.components.ComponentDiscoveryService',
    'com.google.android.datatransport.runtime.backends.TransportBackendDiscovery',
    'com.google.android.datatransport.runtime.scheduling.jobscheduling.JobInfoSchedulerService',
  ],
  receiver: [
    'com.google.firebase.iid.FirebaseInstanceIdReceiver',
    'com.google.android.datatransport.runtime.scheduling.jobscheduling.AlarmManagerSchedulerBroadcastReceiver',
  ],
  provider: ['com.google.firebase.provider.FirebaseInitProvider'],
};

function applyStripPushComponents(androidManifest) {
  const manifest = androidManifest.manifest;
  manifest.$ = manifest.$ ?? {};
  manifest.$['xmlns:tools'] = TOOLS_NAMESPACE;
  const application = AndroidConfig.Manifest.getMainApplicationOrThrow(androidManifest);

  for (const [tag, names] of Object.entries(REMOVED_COMPONENTS)) {
    const entries = (application[tag] = application[tag] ?? []);
    for (const name of names) {
      const existing = entries.find((entry) => entry.$?.['android:name'] === name);
      if (existing) {
        existing.$['tools:node'] = 'remove';
      } else {
        entries.push({ $: { 'android:name': name, 'tools:node': 'remove' } });
      }
    }
  }
  return androidManifest;
}

function withAndroidStripPushComponents(config) {
  return withAndroidManifest(config, (config) => {
    config.modResults = applyStripPushComponents(config.modResults);
    return config;
  });
}

module.exports = withAndroidStripPushComponents;
module.exports.REMOVED_COMPONENTS = REMOVED_COMPONENTS;
module.exports.applyStripPushComponents = applyStripPushComponents;
