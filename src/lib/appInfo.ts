/** What the app says about itself: in About, in the About panel of macOS and in the links of the Help menu. */

/** Filled in at build time from package.json (scripts/app-info.mjs). */
declare const __APP_INFO__: { name: string; version: string; copyright: string; license: string };

export const APP_INFO = __APP_INFO__;

const REPOSITORY_URL = 'https://github.com/zap-syr/pixel-map-studio';
export const RELEASE_NOTES_URL = `${REPOSITORY_URL}/releases`;
export const REPORT_PROBLEM_URL = `${REPOSITORY_URL}/issues/new`;
