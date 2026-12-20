export interface LocalizedEntry {
  readonly en: string;
  readonly ar: string;
}

export type TranslationDictionary = Readonly<Record<string, LocalizedEntry>>;

export function defineDictionary<const T extends Record<string, LocalizedEntry>>(dict: T): T {
  return dict;
}
