import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  DEFAULT_STUDIO_PREFERENCES,
  mergeStudioPreferences,
  parseStudioPreferences,
  resetPreferencesSection,
  STUDIO_PREFERENCES_STORAGE_KEY,
  type PreferencesSectionId,
  type StudioPreferences,
  type StudioPreferencesPatch,
} from '../domain/studioPreferences';
import {
  persistWelcomeStartupPreference,
  readWelcomeStartupPreference,
} from '../domain/welcomeScreenModel';

let currentStudioPreferencesSnapshot: StudioPreferences = DEFAULT_STUDIO_PREFERENCES;

export function getCurrentStudioPreferences(): StudioPreferences {
  return currentStudioPreferencesSnapshot;
}

function readStoredStudioPreferences(): StudioPreferences {
  if (typeof window === 'undefined') {
    return DEFAULT_STUDIO_PREFERENCES;
  }
  const legacyWelcome = readWelcomeStartupPreference();
  try {
    const raw = window.localStorage.getItem(STUDIO_PREFERENCES_STORAGE_KEY);
    if (!raw) {
      return parseStudioPreferences(null, legacyWelcome);
    }
    return parseStudioPreferences(JSON.parse(raw), legacyWelcome);
  } catch {
    return parseStudioPreferences(null, legacyWelcome);
  }
}

function persistStoredStudioPreferences(prefs: StudioPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STUDIO_PREFERENCES_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
  persistWelcomeStartupPreference(prefs.general.showWelcomeOnStartup);
}

interface StudioPreferencesContextValue {
  preferences: StudioPreferences;
  updatePreferences: (patch: StudioPreferencesPatch) => void;
  resetSection: (section: PreferencesSectionId) => void;
  resetAll: () => void;
  importPreferencesJson: (rawJson: string) => { ok: boolean; error?: string };
}

const StudioPreferencesContext = createContext<StudioPreferencesContextValue>({
  preferences: DEFAULT_STUDIO_PREFERENCES,
  updatePreferences: () => {},
  resetSection: () => {},
  resetAll: () => {},
  importPreferencesJson: () => ({ ok: false, error: 'Provider not mounted' }),
});

export function StudioPreferencesProvider({ children }: { children: ReactNode }) {
  const [preferences, setPreferences] = useState<StudioPreferences>(() => {
    const initial = readStoredStudioPreferences();
    currentStudioPreferencesSnapshot = initial;
    return initial;
  });

  useEffect(() => {
    currentStudioPreferencesSnapshot = preferences;
    persistStoredStudioPreferences(preferences);
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.uiDensity = preferences.general.uiDensity;
      document.documentElement.dataset.reduceMotion = preferences.general.reduceMotion
        ? 'true'
        : 'false';
    }
  }, [preferences]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onStorage = (e: StorageEvent) => {
      if (e.key !== STUDIO_PREFERENCES_STORAGE_KEY) return;
      const synced = readStoredStudioPreferences();
      currentStudioPreferencesSnapshot = synced;
      setPreferences(synced);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const updatePreferences = useCallback((patch: StudioPreferencesPatch) => {
    setPreferences((prev) => {
      const next = mergeStudioPreferences(prev, patch);
      currentStudioPreferencesSnapshot = next;
      return next;
    });
  }, []);

  const resetSection = useCallback((section: PreferencesSectionId) => {
    setPreferences((prev) => {
      const next = resetPreferencesSection(prev, section);
      currentStudioPreferencesSnapshot = next;
      return next;
    });
  }, []);

  const resetAll = useCallback(() => {
    const fresh = parseStudioPreferences(null);
    currentStudioPreferencesSnapshot = fresh;
    setPreferences(fresh);
  }, []);

  const importPreferencesJson = useCallback((rawJson: string): { ok: boolean; error?: string } => {
    try {
      const parsedJson = JSON.parse(rawJson);
      if (typeof parsedJson !== 'object' || parsedJson === null || Array.isArray(parsedJson)) {
        return { ok: false, error: 'Preferences file must contain a JSON object.' };
      }
      const next = parseStudioPreferences(parsedJson);
      currentStudioPreferencesSnapshot = next;
      setPreferences(next);
      return { ok: true };
    } catch {
      return { ok: false, error: 'Invalid JSON syntax in preferences file.' };
    }
  }, []);

  const value = useMemo<StudioPreferencesContextValue>(
    () => ({
      preferences,
      updatePreferences,
      resetSection,
      resetAll,
      importPreferencesJson,
    }),
    [preferences, updatePreferences, resetSection, resetAll, importPreferencesJson],
  );

  return (
    <StudioPreferencesContext.Provider value={value}>
      {children}
    </StudioPreferencesContext.Provider>
  );
}

export function useStudioPreferences(): StudioPreferencesContextValue {
  return useContext(StudioPreferencesContext);
}
