/** Languages a patient can choose for letters and calls. Codes are ISO 639-1. */
export const PROFILE_LANGUAGES = {
  en: "English",
  de: "German",
  fr: "French",
  es: "Spanish",
  it: "Italian",
  nl: "Dutch",
  pl: "Polish",
  pt: "Portuguese",
  ro: "Romanian",
  sv: "Swedish",
  ar: "Arabic",
  tr: "Turkish",
  uk: "Ukrainian",
} as const;

export type ProfileLanguage = keyof typeof PROFILE_LANGUAGES;

/** How long a closed account waits before it is deleted for good. Signing in cancels it. */
export const ACCOUNT_DELETION_DAYS = 7;

/** How far back "Who opened my record" goes. */
export const ACCESS_LOG_MONTHS = 12;
/** Views by the same person, for the same reason, within this time show as one line. */
export const ACCESS_LOG_GROUP_MINUTES = 60;
