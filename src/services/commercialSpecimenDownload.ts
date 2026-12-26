import {
  buildCommercialSpecimenFilename,
  buildCommercialSpecimenHtml,
  bytesToBase64,
} from '../domain/commercialSpecimenBuilder';
import { compileLocalFont } from '../domain/localFontCompiler';
import type { FontProject } from '../domain/types';
import { downloadTextFile } from './fileDownloadService';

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
  downloadTextFile(html, filename, 'text/html;charset=utf-8');
  return filename;
}
