// Business data, not copy. Like an Angular environment.ts, but committed: none of it is secret.

export const site = {
  name: "SAM Barber", // never translated
  // Always true: the shop is fictional, so no page goes to search engines
  preview: true,
} as const;
