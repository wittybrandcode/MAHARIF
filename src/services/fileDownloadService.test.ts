import test from 'node:test';
import assert from 'node:assert/strict';
import {
  downloadBlobFile,
  downloadBytesFile,
  downloadTextFile,
  registerNativeFileSaver,
  sanitizeDownloadFilename,
  type NativeFileSavePayload,
} from './fileDownloadService';

test('sanitizeDownloadFilename removes unsafe path characters and preserves Arabic/Latin names', () => {
  assert.equal(sanitizeDownloadFilename('Noor-Naskh.otf'), 'Noor-Naskh.otf');
  assert.equal(sanitizeDownloadFilename('خط-محارف.mft'), 'خط-محارف.mft');
  assert.equal(sanitizeDownloadFilename('../bad:name*?.zip'), '-bad-name-.zip');
  assert.equal(sanitizeDownloadFilename('   ...  ', 'fallback.otf'), 'fallback.otf');
});

test('downloadBlobFile, downloadBytesFile, and downloadTextFile route to registered native saver', async () => {
  const captured: NativeFileSavePayload[] = [];
  registerNativeFileSaver((payload) => {
    captured.push(payload);
  });

  try {
    downloadTextFile('{"ok":true}', 'prefs.json', 'application/json;charset=utf-8');
    downloadBytesFile(new Uint8Array([1, 2, 3, 4]), 'font.otf', 'font/otf');
    downloadBlobFile(new Blob(['svg'], { type: 'image/svg+xml' }), 'glyph.svg');

    assert.equal(captured.length, 3);
    assert.equal(captured[0].filename, 'prefs.json');
    assert.equal(captured[0].mimeType, 'application/json;charset=utf-8');
    assert.equal(await captured[0].blob.text(), '{"ok":true}');

    assert.equal(captured[1].filename, 'font.otf');
    assert.equal(captured[1].mimeType, 'font/otf');
    assert.deepEqual(new Uint8Array(await captured[1].blob.arrayBuffer()), new Uint8Array([1, 2, 3, 4]));

    assert.equal(captured[2].filename, 'glyph.svg');
    assert.equal(captured[2].mimeType, 'image/svg+xml');
  } finally {
    registerNativeFileSaver(null);
  }
});
