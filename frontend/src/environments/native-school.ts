declare const __DONISO_NATIVE_SCHOOL_SLUG__: string;

/**
 * Slug d'école embarqué dans les binaires natifs (un APK par établissement).
 * Injecté au moment du build par `scripts/build-android-apk.mjs` via
 * `ng build --define "__DONISO_NATIVE_SCHOOL_SLUG__='<slug>'"`.
 * Les builds web/PWA ne définissent rien : on retombe sur « ladoniso ».
 */
export const NATIVE_SCHOOL_SLUG: string =
  typeof __DONISO_NATIVE_SCHOOL_SLUG__ === 'string' ? __DONISO_NATIVE_SCHOOL_SLUG__ : 'ladoniso';
