import assert from 'node:assert/strict';
import test from 'node:test';
import {
  classifyLaunchedFileKind,
  registerLaunchQueueHandler,
  type LaunchParamsLike,
} from './pwaLaunchHandler';

test('classifyLaunchedFileKind classifies .mft archives, font binaries, and unsupported files', () => {
  assert.equal(classifyLaunchedFileKind('Qalam.mft'), 'mft');
  assert.equal(classifyLaunchedFileKind('backup.MAHARIF'), 'mft');
  assert.equal(classifyLaunchedFileKind('font.otf'), 'font_binary');
  assert.equal(classifyLaunchedFileKind('font.TTF'), 'font_binary');
  assert.equal(classifyLaunchedFileKind('web.woff'), 'font_binary');
  assert.equal(classifyLaunchedFileKind('modern.WOFF2'), 'font_binary');
  assert.equal(classifyLaunchedFileKind('notes.txt'), 'unsupported');
});

test('registerLaunchQueueHandler consumes window.launchQueue handles safely', async () => {
  type ConsumerFn = (params: LaunchParamsLike) => void | Promise<void>;
  const consumers: ConsumerFn[] = [];
  const received: File[] = [];

  const cleanup = registerLaunchQueueHandler(
    (files) => {
      received.push(...files);
    },
    {
      launchQueue: {
        setConsumer(consumer: ConsumerFn) {
          consumers.push(consumer);
        },
      },
    } as unknown as Window,
  );

  assert.equal(consumers.length, 1, 'Consumer must register on launchQueue');
  const mockFile = new File([new Uint8Array([0x50, 0x4b])], 'launched-project.mft');
  await consumers[0]({
    files: [{ getFile: async () => mockFile }],
  });

  assert.equal(received.length, 1);
  assert.equal(received[0].name, 'launched-project.mft');
  cleanup();

  // Calling after cleanup is a safe no-op
  await consumers[0]({
    files: [{ getFile: async () => mockFile }],
  });
  assert.equal(received.length, 1);
});

test('registerLaunchQueueHandler returns clean no-op when launchQueue is unavailable', () => {
  const cleanup = registerLaunchQueueHandler(() => {}, {} as Window);
  cleanup();
});
