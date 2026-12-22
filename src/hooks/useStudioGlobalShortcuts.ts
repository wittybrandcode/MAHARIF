import { useEffect, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import {
  hasOpenModalDialog,
  isShortcutsHelpKey,
  isTypingTarget,
  resolveShortcutKey,
} from '../domain/domUtils';
import { getActiveUiLocale } from '../i18n/uiLocale';
import {
  classifyLaunchedFileKind,
  registerLaunchQueueHandler,
} from '../services/pwaLaunchHandler';
import type { useStudioStore } from '../state/useStudioStore';

export type StudioStoreInstance = ReturnType<typeof useStudioStore>;

interface UseStudioGlobalShortcutsParams {
  storeRef: MutableRefObject<StudioStoreInstance>;
  hasActiveStudioProject: boolean;
  glyphPickerOpen: boolean;
  setGlyphPickerOpen: Dispatch<SetStateAction<boolean>>;
  shortcutsModalOpen: boolean;
  setShortcutsModalOpen: Dispatch<SetStateAction<boolean>>;
  preferencesModalOpen: boolean;
  setPreferencesModalOpen: Dispatch<SetStateAction<boolean>>;
  openFontImportModal: (initialFile?: File | null, mode?: 'new_project' | 'merge_latin') => void;
}

/**
 * Registers global studio keyboard shortcuts (?, Ctrl+K, Alt+W, Ctrl+Shift+T,
 * Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y outside workspace, Ctrl+Tab / Alt+PageUp/Down)
 * and PWA OS file-launch handlers.
 */
export function useStudioGlobalShortcuts({
  storeRef,
  hasActiveStudioProject,
  glyphPickerOpen,
  setGlyphPickerOpen,
  shortcutsModalOpen,
  setShortcutsModalOpen,
  preferencesModalOpen,
  setPreferencesModalOpen,
  openFontImportModal,
}: UseStudioGlobalShortcutsParams) {
  useEffect(() => {
    return registerLaunchQueueHandler(async (files) => {
      const first = files[0];
      if (!first) return;
      const route = classifyLaunchedFileKind(first.name);
      if (route === 'mft') {
        try {
          const buf = await first.arrayBuffer();
          const res = await storeRef.current.importProjectArchive(buf, first.name);
          const ar = getActiveUiLocale() === 'ar';
          if (res.ok) {
            storeRef.current.notify(
              'success',
              ar ? `تم فتح مشروع ${first.name}.` : `Opened project archive ${first.name}.`,
            );
          } else if (res.error) {
            storeRef.current.notify('error', res.error);
          }
        } catch {
          const ar = getActiveUiLocale() === 'ar';
          storeRef.current.notify(
            'error',
            ar ? 'تعذر فتح ملف المشروع المحدد.' : 'Failed to open launched project file.',
          );
        }
        return;
      }
      if (route === 'font_binary') {
        openFontImportModal(first);
      }
    });
  }, [openFontImportModal, storeRef]);

  // Global "?" keyboard shortcut reference & Ctrl/Cmd+, Studio Preferences toggles
  useEffect(() => {
    const onGlobalModalKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key === ',' || e.code === 'Comma')) {
        if (!preferencesModalOpen && hasOpenModalDialog()) return;
        e.preventDefault();
        setPreferencesModalOpen((prev) => !prev);
        return;
      }
      if (isTypingTarget(e.target)) return;
      if (!isShortcutsHelpKey(e)) return;
      if (!shortcutsModalOpen && hasOpenModalDialog()) return;
      e.preventDefault();
      setShortcutsModalOpen((prev) => !prev);
    };
    window.addEventListener('keydown', onGlobalModalKey);
    return () => window.removeEventListener('keydown', onGlobalModalKey);
  }, [preferencesModalOpen, setPreferencesModalOpen, setShortcutsModalOpen, shortcutsModalOpen]);

  useEffect(() => {
    if (!hasActiveStudioProject) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      const lower = resolveShortcutKey(e);
      const s = storeRef.current;

      // Quick Glyph Tab Picker (Ctrl/Cmd + K)
      if ((e.ctrlKey || e.metaKey) && !e.altKey && lower === 'k') {
        if (!glyphPickerOpen && hasOpenModalDialog()) return;
        e.preventDefault();
        setGlyphPickerOpen((prev) => !prev);
        return;
      }

      if (hasOpenModalDialog()) return;

      // Close Active Glyph Tab (Alt + W)
      if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && lower === 'w') {
        if (s.selectedGlyph && s.openGlyphIds.includes(s.selectedGlyph.id)) {
          e.preventDefault();
          s.closeGlyphTab(s.selectedGlyph.id);
        }
        return;
      }

      // Reopen Last Closed Glyph Tab (Ctrl/Cmd+Shift+T or Alt+Shift+T)
      if ((e.ctrlKey || e.metaKey || e.altKey) && e.shiftKey && lower === 't') {
        e.preventDefault();
        s.reopenLastClosedTab();
        return;
      }

      // Project-level Undo / Redo outside Glyph Workspace (Workspace owns fine-grained per-glyph Undo/Redo)
      if ((e.ctrlKey || e.metaKey) && !e.altKey && s.activeSection !== 'workspace') {
        if (lower === 'z' && !e.shiftKey) {
          if (s.canUndoProject) {
            e.preventDefault();
            s.undoProjectMutation();
          }
          return;
        }
        if ((lower === 'z' && e.shiftKey) || (lower === 'y' && !e.shiftKey)) {
          if (s.canRedoProject) {
            e.preventDefault();
            s.redoProjectMutation();
          }
          return;
        }
      }

      // Cycle Open Glyph Tabs (Ctrl+Tab / Ctrl+Shift+Tab or Alt+PageUp / Alt+PageDown)
      if (
        (e.ctrlKey && !e.altKey && e.key === 'Tab') ||
        (e.altKey && !e.ctrlKey && (e.key === 'PageDown' || e.key === 'PageUp'))
      ) {
        e.preventDefault();
        const delta: -1 | 1 = e.key === 'PageUp' || e.shiftKey ? -1 : 1;
        s.cycleOpenGlyphTab(delta);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [glyphPickerOpen, hasActiveStudioProject, setGlyphPickerOpen, storeRef]);
}
