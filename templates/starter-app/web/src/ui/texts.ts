// UI texts (en, cs, de). Only the UI layer uses them; src/core knows no language.
export type Lang = 'en' | 'cs' | 'de';
export const LANGS: readonly Lang[] = ['en', 'cs', 'de'];

export const TEXTS = {
  en: { title: 'My list', placeholder: 'Add something…', add: 'Add', remove: 'Remove', open: (n: number) => `${n} open`, empty: 'Nothing here yet.', saveFailed: 'Could not save on this device.' },
  cs: { title: 'Můj seznam', placeholder: 'Přidej něco…', add: 'Přidat', remove: 'Smazat', open: (n: number) => `Otevřeno: ${n}`, empty: 'Zatím tu nic není.', saveFailed: 'V tomto zařízení se nepodařilo uložit.' },
  de: { title: 'Meine Liste', placeholder: 'Etwas hinzufügen…', add: 'Hinzufügen', remove: 'Löschen', open: (n: number) => `${n} offen`, empty: 'Noch nichts da.', saveFailed: 'Auf diesem Gerät konnte nicht gespeichert werden.' },
} as const;

/** First supported language of the browser's list, else English. */
export const pickLang = (preferred: readonly string[]): Lang => {
  for (const p of preferred) { const l = p.slice(0, 2).toLowerCase(); if ((LANGS as readonly string[]).includes(l)) return l as Lang; }
  return 'en';
};
