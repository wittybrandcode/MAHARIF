import { commonDictionary } from './common';
import { exportBridgeDictionary } from './exportBridge';
import { previewQaDictionary } from './previewQa';
import type { LocalizedEntry, TranslationDictionary } from './types';
import { typographyDictionary } from './typography';
import { variableDictionary } from './variable';
import { workspaceDictionary } from './workspace';

export type { LocalizedEntry, TranslationDictionary };

export const STUDIO_DICTIONARIES = {
  common: commonDictionary,
  typography: typographyDictionary,
  workspace: workspaceDictionary,
  previewQa: previewQaDictionary,
  variable: variableDictionary,
  exportBridge: exportBridgeDictionary,
} as const;

export type DictionaryNamespace = keyof typeof STUDIO_DICTIONARIES;

export type DictionaryKey = {
  [NS in DictionaryNamespace]: `${NS}.${keyof (typeof STUDIO_DICTIONARIES)[NS] & string}`;
}[DictionaryNamespace];

export function buildFlatDictionary(): Readonly<Record<string, LocalizedEntry>> {
  const flat: Record<string, LocalizedEntry> = {};
  for (const [namespace, entries] of Object.entries(STUDIO_DICTIONARIES)) {
    for (const [entryKey, value] of Object.entries(entries)) {
      flat[`${namespace}.${entryKey}`] = value;
    }
  }
  return flat;
}

export const STUDIO_DICTIONARY = buildFlatDictionary() as Readonly<
  Record<DictionaryKey, LocalizedEntry>
>;

export function translateKey(
  key: DictionaryKey,
  locale: 'en' | 'ar',
  vars?: Readonly<Record<string, string | number>>,
): string {
  const entry = STUDIO_DICTIONARY[key];
  if (!entry) return key;
  const template = locale === 'ar' ? entry.ar : entry.en;
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (_match, name: string) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : `{${name}}`,
  );
}
