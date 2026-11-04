/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// When the Teachable Machine model's camera stops (QUAL 03). The camera must
// never stay on once the model has gone from the Components list, because
// then there is no picture and no Stop camera button. A stand-in camera and
// a stand-in model are used: no real camera or TensorFlow.js is needed.
import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import type { Project } from '../../src/project/model';
import type { GeneratedProgram } from '../../src/blocks/generator';
import type { ModelParts } from '../../src/teachable/source';

const loads: { parts: unknown; resolve: () => void; disposed: boolean }[] = [];
let loadsWait = false;
vi.mock('../../src/teachable/model', () => ({
  loadModel: (parts: unknown) => {
    const entry: (typeof loads)[number] = { parts, resolve: () => undefined, disposed: false };
    loads.push(entry);
    const model = {
      labels: ['thumbs up', 'nothing'],
      predict: async () => ({ label: 'thumbs up', confidence: 87, scores: [], at: performance.now() }),
      dispose: () => {
        entry.disposed = true;
      },
    };
    if (!loadsWait) return Promise.resolve(model);
    return new Promise((resolve) => (entry.resolve = () => resolve(model)));
  },
}));

const { connection, consoleModel, generated, project } = await import('../../src/app/state');
const { t } = await import('../../src/i18n');
const { answerProgramRequest, initTeachable, startCamera, stopCamera, chosenFiles, teachableModel, teachableStatus } = await import('../../src/app/teachable');

class FakeTrack {
  readyState: 'live' | 'ended' = 'live';
  addEventListener(): void {}
  stop(): void {
    this.readyState = 'ended';
  }
}
let tracks: FakeTrack[] = [];
let cameraWaits: (() => void) | null = null;
let cameraHolds = false;

function fakeStream(): MediaStream {
  const track = new FakeTrack();
  tracks.push(track);
  return { getTracks: () => [track], getVideoTracks: () => [track] } as unknown as MediaStream;
}

const parts = { from: 'model.zip', metadata: { labels: ['thumbs up', 'nothing'] } } as unknown as ModelParts;
const blocksProject = (id: string): Project => ({ id, name: id, mode: 'blocks', files: [], components: [], dependencies: [] }) as unknown as Project;
const withModel = { code: '', components: [{ name: 'model', type: 'teachable', pins: {}, link: '' }] } as unknown as GeneratedProgram;
const flush = () => new Promise((r) => setTimeout(r, 0));

beforeAll(() => {
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: {
      getUserMedia: () =>
        cameraHolds ? new Promise<MediaStream>((resolve) => (cameraWaits = () => resolve(fakeStream()))) : Promise.resolve(fakeStream()),
    },
  });
  HTMLMediaElement.prototype.play = () => Promise.resolve();
  project.value = blocksProject('a');
  initTeachable();
});

afterEach(() => {
  stopCamera();
  tracks = [];
  cameraWaits = null;
  cameraHolds = false;
  loadsWait = false;
});

async function cameraOn(): Promise<void> {
  generated.value = withModel;
  chosenFiles.value = parts;
  await startCamera('');
  expect(teachableStatus.value.state).toBe('on');
  expect(tracks.at(-1)?.readyState).toBe('live');
}

describe('the Teachable Machine camera stops (QUAL 03)', () => {
  test('when the model’s setup block is deleted', async () => {
    await cameraOn();
    generated.value = { ...withModel, components: [] } as GeneratedProgram;
    expect(teachableStatus.value.state).toBe('off');
    expect(tracks.every((t) => t.readyState === 'ended')).toBe(true);
  });

  test('when another project opens while the camera permission prompt is still open', async () => {
    generated.value = withModel;
    chosenFiles.value = parts;
    cameraHolds = true;
    const starting = startCamera('');
    await flush();
    expect(teachableStatus.value.state).toBe('loading');
    project.value = blocksProject('b');
    // The creator allows the camera after the new project has opened.
    cameraWaits!();
    await starting;
    expect(teachableStatus.value.state).toBe('off');
    expect(tracks.length).toBe(1);
    expect(tracks[0].readyState).toBe('ended');
  });

  test('when another project opens while the model is loading, and the old model is not kept', async () => {
    project.value = blocksProject('c');
    generated.value = withModel;
    chosenFiles.value = { ...parts } as ModelParts;
    loadsWait = true;
    const starting = startCamera('');
    await flush();
    project.value = blocksProject('d');
    loads.at(-1)!.resolve();
    await starting;
    expect(teachableStatus.value.state).toBe('off');
    expect(tracks.length).toBe(0);
    expect(loads.at(-1)!.disposed).toBe(true);
    expect(teachableModel.value).toBe(null);
  });

  test('not when the blocks change but the model is still there', async () => {
    await cameraOn();
    generated.value = { ...withModel };
    expect(teachableStatus.value.state).toBe('on');
    expect(tracks.at(-1)?.readyState).toBe('live');
  });
});

describe('a Python project that asks the model', () => {
  test('is told the model only works in Blocks projects, not to look in the Components list', () => {
    project.value = { ...blocksProject('python copy'), mode: 'python' } as Project;
    const notice = vi.spyOn(consoleModel, 'notice');
    connection.state.value = 'running';
    expect(answerProgramRequest('tm 1')).toBe('1 0 ');
    expect(notice.mock.calls.map((c) => c[0])).toEqual([t('teachable.cameraOffPython')]);
    notice.mockRestore();
  });
});
