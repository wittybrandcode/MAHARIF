import { useEffect, useRef, useState } from 'react';
import { handleWorkspaceKeyDown } from './shortcuts/workspaceKeyboardDispatcher';
import type {
  UseWorkspaceKeyboardShortcutsParams,
  WorkspaceKeyboardEventLike,
  WorkspaceKeyHandlerContext,
} from './shortcuts/workspaceShortcutMap';

export { handleWorkspaceKeyDown };
export type { WorkspaceKeyboardEventLike, WorkspaceKeyHandlerContext };

export function useWorkspaceKeyboardShortcuts(params: UseWorkspaceKeyboardShortcutsParams) {
  const paramsRef = useRef(params);
  paramsRef.current = params;

  const [altPressed, setAltPressed] = useState(false);
  const [shiftPressed, setShiftPressed] = useState(false);
  const [spacePressedLocal, setSpacePressedLocal] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const current = paramsRef.current;
      handleWorkspaceKeyDown(e, {
        ...current,
        setSpacePressed: (next) => {
          current.setSpacePressed(next);
          setSpacePressedLocal(next);
        },
        setAltPressed,
        setShiftPressed,
      });
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Alt') setAltPressed(false);
      if (e.key === 'Shift') setShiftPressed(false);
      if (e.code === 'Space') {
        paramsRef.current.setSpacePressed(false);
        setSpacePressedLocal(false);
      }
    };

    const onWindowBlur = () => {
      setAltPressed(false);
      setShiftPressed(false);
      paramsRef.current.setSpacePressed(false);
      setSpacePressedLocal(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, []);

  return {
    altPressed,
    shiftPressed,
    spacePressed: spacePressedLocal,
  };
}
