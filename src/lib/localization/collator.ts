const collators = new Map<string, Intl.Collator>();

/** Cached per language because constructing a collator for every sort is expensive. */
export function collatorForLanguage(language: string): Intl.Collator {
  const locale = language === "en-XA" ? "en" : language;
  let collator = collators.get(locale);
  if (!collator) {
    collator = new Intl.Collator(locale);
    collators.set(locale, collator);
  }
  return collator;
}
