import type { MutableRefObject } from 'react';
import type { FontProject } from '../../domain/types';
import type { CommitProjectMutationFn } from '../projectTransaction';
import type { StudioToast } from '../storeUtils';

export interface GlyphActionsBaseParams {
  projectsRef: MutableRefObject<FontProject[]>;
  activeProjectIdRef: MutableRefObject<string | null>;
  activeProject: FontProject | null;
  commitProjectMutation: CommitProjectMutationFn;
  notify: (
    tone: StudioToast['tone'],
    message: string,
    action?: StudioToast['action'],
  ) => void;
}
