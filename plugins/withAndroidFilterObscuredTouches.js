const { AndroidConfig, withAndroidStyles, withMainActivity } = require('expo/config-plugins');

/**
 * SF-0020: drops touches that arrive while another app's window covers the
 * touched point (tapjacking).
 *
 * Two layers:
 * - `android:filterTouchesWhenObscured` in the app theme. A View reads its
 *   attributes from the theme of the context it is built with, so every view
 *   the app creates carries the filter — including the content of React Native
 *   modals (the app's confirm dialogs, recovery-code reveals), which live in
 *   their own dialog window that no single activity view covers.
 * - The same flag on the activity's decor view right after super.onCreate, so
 *   the main window filters touches even if a library builds a view with a
 *   theme of its own.
 *
 * Android 12 and later already blocks untrusted overlays from passing touches
 * through, so there this is a second layer; Android 11 and earlier (minSdk 24)
 * depend on it. Accessibility services are unaffected: their gestures and
 * actions are not touches obscured by a window overlay.
 */

const THEME_ITEM = 'android:filterTouchesWhenObscured';
const MARKER = '// ovumcy-filter-obscured-touches';
const KOTLIN_FILTER = `    ${MARKER}
    window.decorView.filterTouchesWhenObscured = true
`;

function installObscuredTouchFilter(mainActivity, language) {
  if (language !== 'kt') {
    throw new Error(`withAndroidFilterObscuredTouches: MainActivity.${language} is not supported (Kotlin only)`);
  }
  if (mainActivity.includes(MARKER)) {
    return mainActivity;
  }
  const superCall = /^[ \t]*super\.onCreate\([^)]*\)[^\n]*\n/m.exec(mainActivity);
  if (!superCall) {
    throw new Error('withAndroidFilterObscuredTouches: MainActivity.kt has no super.onCreate call');
  }
  const at = superCall.index + superCall[0].length;
  return `${mainActivity.slice(0, at)}${KOTLIN_FILTER}${mainActivity.slice(at)}`;
}

function setObscuredTouchFilterThemeItem(stylesXml) {
  return AndroidConfig.Styles.assignStylesValue(stylesXml, {
    add: true,
    name: THEME_ITEM,
    parent: AndroidConfig.Styles.getAppThemeGroup(),
    value: 'true',
  });
}

function withAndroidFilterObscuredTouches(config) {
  const withTheme = withAndroidStyles(config, (stylesConfig) => {
    stylesConfig.modResults = setObscuredTouchFilterThemeItem(stylesConfig.modResults);
    return stylesConfig;
  });
  return withMainActivity(withTheme, (activityConfig) => {
    activityConfig.modResults.contents = installObscuredTouchFilter(
      activityConfig.modResults.contents,
      activityConfig.modResults.language
    );
    return activityConfig;
  });
}

module.exports = withAndroidFilterObscuredTouches;
module.exports.installObscuredTouchFilter = installObscuredTouchFilter;
module.exports.setObscuredTouchFilterThemeItem = setObscuredTouchFilterThemeItem;
