/**
 * Pure domain coordinator for latest-wins asynchronous font compilation jobs.
 *
 * Whenever a newer compilation begins (or the active project mutates / unmounts),
 * any stale in-flight compilation is aborted cleanly via `AbortController` and its
 * generation token is invalidated so late completions never overwrite fresher state.
 */

export interface LatestCompileRun {
  readonly runId: number;
  readonly signal: AbortSignal;
  /** Returns true iff this run is still the latest active compilation and has not been aborted. */
  isCurrent: () => boolean;
}

export class LatestCompileCoordinator {
  private generation = 0;
  private activeRunId: number | null = null;
  private activeController: AbortController | null = null;

  /**
   * Cancels any previous in-flight run and starts a fresh latest-wins compilation run.
   */
  beginRun(): LatestCompileRun {
    if (this.activeController) {
      this.activeController.abort();
      this.activeController = null;
    }

    this.generation += 1;
    const runId = this.generation;
    const controller = new AbortController();
    this.activeRunId = runId;
    this.activeController = controller;

    return {
      runId,
      signal: controller.signal,
      isCurrent: () => this.generation === runId && !controller.signal.aborted,
    };
  }

  /**
   * Cancels the currently active run (if any) and advances the generation token so
   * any pending async continuation immediately becomes stale.
   */
  cancel(): boolean {
    const hadActive = this.activeController !== null;
    if (this.activeController) {
      this.activeController.abort();
      this.activeController = null;
    }
    this.activeRunId = null;
    this.generation += 1;
    return hadActive;
  }

  /**
   * Marks `runId` as finished. If a newer run already superseded it, this is a no-op
   * and returns `false`.
   */
  finish(runId: number): boolean {
    if (this.activeRunId !== runId) {
      return false;
    }
    this.activeRunId = null;
    this.activeController = null;
    return true;
  }

  isRunning(): boolean {
    return this.activeController !== null;
  }

  getCurrentGeneration(): number {
    return this.generation;
  }
}
