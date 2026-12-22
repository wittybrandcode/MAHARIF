export type LaunchedFileRoute = 'mft' | 'font_binary' | 'unsupported';

export interface LaunchFileHandleLike {
  getFile: () => Promise<File>;
}

export interface LaunchParamsLike {
  files?: LaunchFileHandleLike[];
}

export interface LaunchQueueLike {
  setConsumer: (consumer: (launchParams: LaunchParamsLike) => void | Promise<void>) => void;
}

export function classifyLaunchedFileKind(filename: string): LaunchedFileRoute {
  const lower = filename.trim().toLowerCase();
  if (
    lower.endsWith('.mft') ||
    lower.endsWith('.maharif') ||
    lower.endsWith('.json') ||
    lower.endsWith('.ufo.zip') ||
    lower.endsWith('.zip')
  ) {
    return 'mft';
  }
  if (
    lower.endsWith('.otf') ||
    lower.endsWith('.ttf') ||
    lower.endsWith('.woff') ||
    lower.endsWith('.woff2')
  ) {
    return 'font_binary';
  }
  return 'unsupported';
}

export function registerLaunchQueueHandler(
  onLaunchFiles: (files: File[]) => void | Promise<void>,
  targetWindow: (Window & { launchQueue?: LaunchQueueLike }) | undefined = typeof window !== 'undefined'
    ? (window as Window & { launchQueue?: LaunchQueueLike })
    : undefined,
): () => void {
  const launchQueue = targetWindow?.launchQueue;
  if (!launchQueue || typeof launchQueue.setConsumer !== 'function') {
    return () => {};
  }

  let disposed = false;

  launchQueue.setConsumer(async (launchParams) => {
    if (disposed || !launchParams?.files || launchParams.files.length === 0) return;
    const resolved: File[] = [];
    for (const handle of launchParams.files) {
      if (handle && typeof handle.getFile === 'function') {
        try {
          const file = await handle.getFile();
          if (file) resolved.push(file);
        } catch {
          // Ignore unreadable handle without crashing app startup
        }
      }
    }
    if (!disposed && resolved.length > 0) {
      await onLaunchFiles(resolved);
    }
  });

  return () => {
    disposed = true;
  };
}
