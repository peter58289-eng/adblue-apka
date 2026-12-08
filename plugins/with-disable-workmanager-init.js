const { withAndroidManifest } = require('expo/config-plugins');

/**
 * Expo SDK 58 + react-native-maps: WorkManagerInitializer crashes at process start
 * when R8 strips Room constructors. Removing the Startup initializer avoids the
 * crash path; WorkManager can still init lazily if a library needs it later.
 */
function withDisableWorkManagerInit(config) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    if (!manifest.$) manifest.$ = {};
    manifest.$['xmlns:tools'] = 'http://schemas.android.com/tools';

    const application = manifest.application?.[0];
    if (!application) return cfg;
    if (!Array.isArray(application.provider)) application.provider = [];

    application.provider.push({
      $: {
        'android:name': 'androidx.startup.InitializationProvider',
        'android:authorities': '${applicationId}.androidx-startup',
        'android:exported': 'false',
        'tools:node': 'merge',
      },
      'meta-data': [
        {
          $: {
            'android:name': 'androidx.work.WorkManagerInitializer',
            'tools:node': 'remove',
          },
        },
      ],
    });

    return cfg;
  });
}

module.exports = withDisableWorkManagerInit;
