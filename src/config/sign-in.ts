/** Wrong passwords allowed for one email before sign-in is paused. */
export const SIGN_IN_MAX_FAILURES = 5;
/** Wrong passwords older than this are forgotten. */
export const SIGN_IN_FAILURE_WINDOW_MINUTES = 15;
/** How long sign-in stays paused. Resetting the password ends the pause at once. */
export const SIGN_IN_PAUSE_MINUTES = 15;

/** How far back "Recent sign-ins" in the settings goes. */
export const SIGN_IN_HISTORY_DAYS = 90;
/** Most rows shown in "Recent sign-ins". */
export const SIGN_IN_HISTORY_ROWS = 20;

/** Browser cookie that tells us a browser was seen before. Holds a random value only. */
export const DEVICE_COOKIE = "aurelia_device";
/** Browsers cap cookies at about 400 days. */
export const DEVICE_COOKIE_DAYS = 400;
