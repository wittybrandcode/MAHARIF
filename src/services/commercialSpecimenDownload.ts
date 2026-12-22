import {
  buildCommercialSpecimenFilename,
  buildCommercialSpecimenHtml,
  bytesToBase64,
} from '../domain/commercialSpecimenBuilder';
import { compileLocalFont } from '../domain/localFontCompiler';
import type { FontProject } from '../domain/types';

export function downloadCommercialSpecimenHtml(
  project: FontProject,
  options: {
    locale: 'en' | 'ar';
    woff2Bytes?: Uint8Array;
    ttfBytes?: Uint8Array;
  },
): string {
  let embeddedTtfBytes = options.ttfBytes;
  if (!options.woff2Bytes && !embeddedTtfBytes) {
    try {
      embeddedTtfBytes = compileLocalFont(project, { format: 'ttf' }).bytes;
    } catch {
      embeddedTtfBytes = undefined;
    }
  }
  const html = buildCommercialSpecimenHtml(project, {
    locale: options.locale,
    embeddedWoff2Base64: options.woff2Bytes ? bytesToBase64(options.woff2Bytes) : undefined,
    embeddedTtfBase64:
      !options.woff2Bytes && embeddedTtfBytes ? bytesToBase64(embeddedTtfBytes) : undefined,
  });
  const filename = buildCommercialSpecimenFilename(project);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}
