import type { ConfigContext, ExpoConfig } from 'expo/config';

/** Typed view of the environment: React Native's globals type `process.env` values loosely. */
const env: Record<string, string | undefined> = process.env;

/** Store version. Bump it whenever native code changes: OTA updates only reach builds of the same version. */
const VERSION = '1.0.0';
/** expo.dev project and the account that owns it (EAS builds, updates and push tokens). */
const EAS_PROJECT_ID = 'b495bb1b-b225-4328-9f19-c93066bcf72d';
const EAS_OWNER = 'touchgrass2026s-team';
/** Kotlin for Android builds (see the expo-build-properties entry below). */
const ANDROID_KOTLIN_VERSION = '2.4.0';
/** Host serving share links and /.well-known association files (apps/web in production). */
const LINK_HOST = env.EXPO_PUBLIC_LINK_HOST ?? 'touchgrass.co.in';
/** EAS profiles (eas.json) set APP_VARIANT so development and preview builds install beside the store app. */
const VARIANT = env.APP_VARIANT ?? 'production';
const SUFFIX = VARIANT === 'production' ? '' : `.${VARIANT}`;
/** expo-camera and expo-image-picker both write the iOS camera prompt; keep one text covering both uses. */
const CAMERA_PURPOSE =
  'TouchGrass uses the camera for your verification selfie and so hosts can scan check-in codes at the door.';
/** expo-image-picker and expo-media-library both write the iOS photo library prompt; keep one text. */
const PHOTOS_PURPOSE =
  'TouchGrass lets you choose photos and videos for your profile, your stories and your Lore.';
const CALENDAR_PURPOSE =
  'TouchGrass adds plans you pull up to to your calendar and keeps them up to date.';
const NAME = VARIANT === 'production' ? 'TouchGrass' : `TouchGrass (${VARIANT})`;

/**
 * Data the app sends to our servers, for the iOS privacy manifest. It must agree with the App Store privacy
 * answers and the privacy policy (docs/STORE_LISTING.md → Privacy answers); change all three together. Every
 * type is linked to the account and none is used for tracking.
 */
const FUNCTIONALITY = 'NSPrivacyCollectedDataTypePurposeAppFunctionality';
const collected = (type: string, purposes: string[] = [FUNCTIONALITY]) => ({
  NSPrivacyCollectedDataType: `NSPrivacyCollectedDataType${type}`,
  NSPrivacyCollectedDataTypeLinked: true,
  NSPrivacyCollectedDataTypeTracking: false,
  NSPrivacyCollectedDataTypePurposes: purposes,
});
const COLLECTED_DATA_TYPES = [
  collected('Name'),
  collected('PhoneNumber'),
  collected('EmailAddress'),
  collected('PhotosorVideos'),
  collected('EmailsOrTextMessages'),
  collected('OtherUserContent'),
  collected('PreciseLocation'),
  collected('CoarseLocation', [
    FUNCTIONALITY,
    'NSPrivacyCollectedDataTypePurposeProductPersonalization',
  ]),
  collected('Contacts'),
  collected('UserID'),
  collected('DeviceID'),
  collected('PurchaseHistory'),
  collected('OtherFinancialInfo'),
  collected('ProductInteraction', ['NSPrivacyCollectedDataTypePurposeAnalytics']),
  collected('CrashData'),
  collected('PerformanceData'),
  // Birthday (18+ check) and gender (women-only and men-only plans).
  collected('OtherDataTypes'),
];
/**
 * Firebase phone sign-in (D-166) is built in only when the build has the Firebase config files: EAS file
 * variables GOOGLE_SERVICES_JSON (Android) and GOOGLE_SERVICE_INFO_PLIST (iOS) hold their paths. Without
 * them (local builds, Expo Go) the app signs in with the server's own codes.
 */
const ANDROID_FIREBASE = env.GOOGLE_SERVICES_JSON;
const IOS_FIREBASE = env.GOOGLE_SERVICE_INFO_PLIST;
const FIREBASE = Boolean(ANDROID_FIREBASE || IOS_FIREBASE);

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: NAME,
  slug: 'touchgrass',
  owner: EAS_OWNER,
  // EAS Update: JS-only fixes reach installed builds on their channel (eas.json) without a store release.
  // `appVersion` keeps an update from loading into a build whose native code doesn't match.
  updates: { url: `https://u.expo.dev/${EAS_PROJECT_ID}` },
  runtimeVersion: { policy: 'appVersion' },
  scheme: 'touchgrass',
  version: VERSION,
  orientation: 'portrait',
  // The company logo (D-152); generated from assets/brand/logo-source.png.
  icon: './assets/icon.png',
  // Follows the phone's light/dark setting (D-153); Settings → Appearance can override it in the app.
  userInterfaceStyle: 'automatic',
  ios: {
    bundleIdentifier: `app.touchgrass${SUFFIX}`,
    supportsTablet: false,
    associatedDomains: [`applinks:${LINK_HOST}`],
    // Directions (D-211): ask whether Google Maps is installed before falling back to Apple Maps.
    infoPlist: {
      LSApplicationQueriesSchemes: ['comgooglemaps'],
      // Firebase phone sign-in verifies the device with a silent push; without it every sign-in shows reCAPTCHA.
      UIBackgroundModes: ['remote-notification'],
      // iOS 17+: the app updates events it added (D-221), which needs full calendar access.
      NSCalendarsFullAccessUsageDescription: CALENDAR_PURPOSE,
    },
    // Apple Maps on iOS (no Google provider), so no Maps key here.
    config: { usesNonExemptEncryption: false },
    // Required-reason APIs used by React Native and Expo modules (App Store privacy manifest, D-239).
    privacyManifests: {
      NSPrivacyTracking: false,
      NSPrivacyTrackingDomains: [],
      NSPrivacyCollectedDataTypes: COLLECTED_DATA_TYPES,
      NSPrivacyAccessedAPITypes: [
        {
          NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryUserDefaults',
          NSPrivacyAccessedAPITypeReasons: ['CA92.1'],
        },
        {
          NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryFileTimestamp',
          NSPrivacyAccessedAPITypeReasons: ['C617.1'],
        },
        {
          NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategorySystemBootTime',
          NSPrivacyAccessedAPITypeReasons: ['35F9.1'],
        },
        {
          NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryDiskSpace',
          NSPrivacyAccessedAPITypeReasons: ['E174.1'],
        },
      ],
    },
    ...(IOS_FIREBASE ? { googleServicesFile: IOS_FIREBASE } : {}),
  },
  android: {
    package: `app.touchgrass${SUFFIX}`,
    adaptiveIcon: { foregroundImage: './assets/adaptive-icon.png', backgroundColor: '#E5FB46' },
    // Tokens live in the Keystore, but cached screens and preferences must not ride along in cloud backups.
    allowBackup: false,
    // Pulled in by Expo modules but unused: no audio, no contact writes, media picked with the system picker,
    // and the gallery is only written to (D-218), never read. WRITE_EXTERNAL_STORAGE stays: Android 12 and
    // older need it to save Lore photos to the gallery (Android 13+ ignores it and asks nothing).
    blockedPermissions: [
      'android.permission.RECORD_AUDIO',
      'android.permission.WRITE_CONTACTS',
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.READ_MEDIA_IMAGES',
      'android.permission.READ_MEDIA_VIDEO',
      'android.permission.READ_MEDIA_AUDIO',
      'android.permission.READ_MEDIA_VISUAL_USER_SELECTED',
      'android.permission.ACCESS_MEDIA_LOCATION',
      'android.permission.SYSTEM_ALERT_WINDOW',
      // Live location is foreground only and reminders are server pushes: no background location, foreground
      // service or exact alarms (each needs a Play declaration). SOS opens the SMS app; it never sends SMS itself.
      'android.permission.ACCESS_BACKGROUND_LOCATION',
      'android.permission.FOREGROUND_SERVICE',
      'android.permission.FOREGROUND_SERVICE_LOCATION',
      'android.permission.SCHEDULE_EXACT_ALARM',
      'android.permission.USE_EXACT_ALARM',
      'android.permission.SEND_SMS',
      'android.permission.READ_SMS',
      'android.permission.RECEIVE_SMS',
    ],
    config: { googleMaps: { apiKey: env.EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_KEY } },
    ...(ANDROID_FIREBASE ? { googleServicesFile: ANDROID_FIREBASE } : {}),
    intentFilters: [
      {
        action: 'VIEW',
        autoVerify: true,
        data: ['/e/', '/u/', '/c/', '/claim/', '/invite/'].map((pathPrefix) => ({
          scheme: 'https',
          host: LINK_HOST,
          pathPrefix,
        })),
        category: ['BROWSABLE', 'DEFAULT'],
      },
    ],
  },
  plugins: [
    'expo-router',
    'expo-localization',
    // Tokens are not behind biometrics, so no Face ID prompt.
    ['expo-secure-store', { faceIDPermission: false }],
    [
      'expo-splash-screen',
      { image: './assets/splash.png', imageWidth: 200, backgroundColor: '#E5FB46' },
    ],
    [
      'expo-camera',
      {
        cameraPermission: CAMERA_PURPOSE,
        microphonePermission: false,
        recordAudioAndroid: false,
      },
    ],
    [
      'expo-contacts',
      {
        contactsPermission:
          'TouchGrass checks which of your contacts are already here so you can add them to your squad. Numbers are hashed on your phone before matching.',
      },
    ],
    [
      'expo-calendar',
      {
        calendarPermission: CALENDAR_PURPOSE,
        remindersPermission: false,
      },
    ],
    [
      'expo-image-picker',
      {
        photosPermission: PHOTOS_PURPOSE,
        cameraPermission: CAMERA_PURPOSE,
        microphonePermission: false,
      },
    ],
    // "Save to phone" in Lore (D-218): add-only access to the photo library, nothing is read from it.
    [
      'expo-media-library',
      {
        photosPermission: PHOTOS_PURPOSE,
        savePhotosPermission: 'TouchGrass saves the Lore photos you choose to your photo library.',
        isAccessMediaLocationEnabled: false,
        granularPermissions: [],
      },
    ],
    ['expo-notifications', { color: '#E5FB46' }],
    [
      'expo-location',
      {
        // Every use is named (guideline 5.1.1(ii)): nearby plans, check-in, and the live location and SOS the
        // person starts themselves.
        locationWhenInUsePermission:
          'TouchGrass uses your location to find plans nearby, to check you in when you arrive, and to share where you are with your trusted contacts when you start live location or SOS.',
        locationFullAccuracyPermission:
          'TouchGrass needs your precise location for a moment to check you in at the venue.',
        // Foreground only: no background location, no motion data.
        locationAlwaysAndWhenInUsePermission: false,
        locationAlwaysPermission: false,
        motionUsagePermission: false,
        isAndroidBackgroundLocationEnabled: false,
        isAndroidForegroundServiceEnabled: false,
      },
    ],
    ...(FIREBASE ? ['@react-native-firebase/app', '@react-native-firebase/auth'] : []),
    // Crash reports with readable stack traces: source maps upload during EAS builds when SENTRY_AUTH_TOKEN
    // is set (EAS secret); without it the plugin is left out so builds never fail on the upload.
    ...(env.SENTRY_AUTH_TOKEN
      ? [
          [
            '@sentry/react-native/expo',
            { organization: env.SENTRY_ORG, project: env.SENTRY_PROJECT ?? 'touchgrass-app' },
          ] as [string, unknown],
        ]
      : []),
    [
      'expo-build-properties',
      {
        // React Native Firebase 27 and the Firebase Android libraries it pulls in are built with Kotlin 2.4;
        // the Expo default (2.2) cannot read them ("incompatible version of Kotlin"). The Firebase modules
        // are autolinked even without the Firebase files, so this applies to every Android build.
        android: {
          kotlinVersion: ANDROID_KOTLIN_VERSION,
          // Google Play requires a recent target API for new apps (API 36 from August 2026).
          targetSdkVersion: 36,
          // Release builds refuse plain http. Allow it only when the build talks to a local http API (the
          // Maestro emulator run, D-190); store builds use https and stay locked down.
          usesCleartextTraffic: (env.EXPO_PUBLIC_API_URL ?? '').startsWith('http://'),
        },
        // Firebase on iOS needs its pods linked as static frameworks.
        ...(FIREBASE ? { ios: { useFrameworks: 'static' } } : {}),
      },
    ] as [string, unknown],
  ],
  experiments: { typedRoutes: true },
  extra: {
    apiUrl: env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000',
    realtimeUrl: env.EXPO_PUBLIC_REALTIME_URL ?? 'http://localhost:4001',
    webUrl: env.EXPO_PUBLIC_WEB_URL ?? 'http://localhost:3000',
    appStoreUrl: env.EXPO_PUBLIC_APP_STORE_URL,
    playStoreUrl: env.EXPO_PUBLIC_PLAY_STORE_URL,
    sentryDsn: env.EXPO_PUBLIC_SENTRY_DSN,
    /** The build includes Firebase phone sign-in (D-166). */
    firebasePhoneAuth: FIREBASE,
    e2e: env.EXPO_PUBLIC_E2E === '1',
    // The EAS project (expo.dev, @touchgrass2026s-team/touchgrass). Not a secret; an env value overrides it.
    eas: { projectId: env.EXPO_PUBLIC_EAS_PROJECT_ID ?? EAS_PROJECT_ID },
  },
});
