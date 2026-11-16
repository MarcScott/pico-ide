/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// The Teachable Machine model part: the request line protocol between a
// running program and the IDE, reading model files and links, and the
// generated MicroPython. No camera or Pico is needed.
import { beforeAll, describe, expect, test } from 'vitest';
import * as Blockly from 'blockly/core';
import { zipSync } from 'fflate';
import * as tf from '@tensorflow/tfjs-core';
import '@tensorflow/tfjs-backend-cpu';
import * as tfl from '@tensorflow/tfjs-layers';
import { registerBlocks } from '../../src/blocks/register';
import { generateProgram } from '../../src/blocks/generator';
import { validateWorkspace } from '../../src/blocks/validate';
import { countComponents } from '../../src/blocks/workspace';
import { getProfile } from '../../src/board/profiles';
import { RequestFilter, requestRouter } from '../../src/transport/requests';
import { cleanLabel, teachableAnswer, teachableQuestion, topPrediction, FRESH_MS, type Prediction } from '../../src/teachable/protocol';
import { MAX_MODEL_BYTES, modelFromFiles, modelFromLink, normaliseLink, readMetadata, TeachableError, type ModelParts } from '../../src/teachable/source';
import msgs from '../../src/i18n/blocks/en.json';

beforeAll(() => registerBlocks(msgs as Record<string, string>));

const enc = (s: string) => new TextEncoder().encode(s);
const keyOf = (fn: () => unknown): string => {
  try {
    fn();
  } catch (err) {
    if (err instanceof TeachableError) return err.key;
    throw err;
  }
  return 'no error';
};
const keyOfAsync = async (p: Promise<unknown>): Promise<string> =>
  p.then(
    () => 'no error',
    (err) => (err instanceof TeachableError ? err.key : Promise.reject(err)),
  );

describe('requests from a running program (RUN 06)', () => {
  test('request lines are kept out of the console, even when split between chunks', () => {
    const f = new RequestFilter();
    const a = f.push('hello\r\n\x1e');
    const b = f.push('?tm 1');
    const c = f.push('2\r\nafter\r\n');
    expect(a.output + b.output + c.output).toBe('hello\r\nafter\r\n');
    expect([...a.requests, ...b.requests, ...c.requests]).toEqual(['tm 12']);
  });

  test('a record separator that does not start a request is ordinary output', () => {
    const f = new RequestFilter();
    const r = f.push('a\x1eb\x1e{"x":1}\n');
    expect(r).toEqual({ output: 'a\x1eb\x1e{"x":1}\n', requests: [] });
  });

  test('a request that never ends is given back as output, so nothing is hidden for good', () => {
    const f = new RequestFilter();
    expect(f.push('\x1e?tm').output).toBe('');
    expect(f.flush()).toBe('\x1e?tm');
    const long = '\x1e?' + 'x'.repeat(200);
    expect(new RequestFilter().push(long).output).toBe(long);
  });

  test('known requests are answered as one line; unknown ones show in the console', () => {
    const shown: string[] = [];
    const sent: string[] = [];
    const router = requestRouter(
      (r) => (r === 'tm 1' ? '1 87 thumbs\nup' : null),
      (text) => shown.push(text),
      (line) => sent.push(line),
    );
    router.push('tick\r\n\x1e?tm 1\r\n\x1e?what\r\n');
    router.end();
    expect(sent).toEqual(['1 87 thumbs up\n']);
    expect(shown.join('')).toBe('tick\r\n?what\n');
  });
});

describe('Teachable Machine answers', () => {
  const seen = (label: string, confidence: number, at = 1000): Prediction => ({ label, confidence, at, scores: [] });

  test('a request carries its question number', () => {
    expect(teachableQuestion('tm 1')).toBe(1);
    expect(teachableQuestion('tm 123456789')).toBe(123456789);
    expect(teachableQuestion('tm')).toBeNull();
    expect(teachableQuestion('tm x')).toBeNull();
    expect(teachableQuestion('tmx 1')).toBeNull();
  });

  test('the answer is the question number, a whole confidence from 0 to 100 and the label', () => {
    expect(teachableAnswer(3, seen('thumbs up', 87.4), 1100)).toBe('3 87 thumbs up');
    expect(teachableAnswer(3, seen('a', 140), 1100)).toBe('3 100 a');
    expect(teachableAnswer(3, seen('a', -5), 1100)).toBe('3 0 a');
  });

  test('no model, no camera or an old prediction gives confidence 0 and an empty label', () => {
    expect(teachableAnswer(1, null, 0)).toBe('1 0 ');
    expect(teachableAnswer(1, seen('cat', 90, 0), FRESH_MS + 1)).toBe('1 0 ');
    expect(teachableAnswer(1, seen('', 90), 1000)).toBe('1 0 ');
  });

  test('labels cannot end the line early or send Ctrl-C to the Pico', () => {
    expect(cleanLabel('a\nb\x03c\x7f')).toBe('a b c ');
    expect(teachableAnswer(1, seen('two\nlines', 50), 1000)).toBe('1 50 two lines');
  });

  test('the most likely label wins, with every score kept for the preview', () => {
    const p = topPrediction(['cat', 'dog', 'nothing'], [0.1, 0.75, 0.15], 5);
    expect(p).toEqual({
      label: 'dog',
      confidence: 75,
      at: 5,
      scores: [
        { label: 'cat', confidence: 10 },
        { label: 'dog', confidence: 75 },
        { label: 'nothing', confidence: 15 },
      ],
    });
  });
});

describe('model links and files', () => {
  test('only Teachable Machine links are accepted, in any of the usual forms', () => {
    const base = 'https://teachablemachine.withgoogle.com/models/bXy2kDNi/';
    expect(normaliseLink(base)).toBe(base);
    expect(normaliseLink('https://teachablemachine.withgoogle.com/models/bXy2kDNi')).toBe(base);
    expect(normaliseLink('  teachablemachine.withgoogle.com/models/bXy2kDNi/model.json ')).toBe(base);
    expect(normaliseLink(`${base}metadata.json`)).toBe(base);
    expect(normaliseLink('http://teachablemachine.withgoogle.com/models/bXy2kDNi/')).toBeNull();
    expect(normaliseLink('https://example.com/models/bXy2kDNi/')).toBeNull();
    expect(normaliseLink('https://teachablemachine.withgoogle.com.example.com/models/x/')).toBeNull();
    expect(normaliseLink('https://teachablemachine.withgoogle.com/models/../../x/')).toBeNull();
    expect(normaliseLink('')).toBeNull();
  });

  test('metadata gives the labels and picture size; pose and sound models are refused', () => {
    expect(readMetadata({ packageName: '@teachablemachine/image', labels: ['a', 'b'] })).toEqual({ labels: ['a', 'b'], imageSize: 224, grayscale: false });
    expect(readMetadata({ labels: ['a'], imageSize: 96, grayscale: true })).toEqual({ labels: ['a'], imageSize: 96, grayscale: true });
    expect(keyOf(() => readMetadata({ packageName: '@teachablemachine/pose', labels: ['a'] }))).toBe('teachable.err.notImage');
    expect(keyOf(() => readMetadata({ labels: [] }))).toBe('teachable.err.files');
    expect(keyOf(() => readMetadata({ labels: [1, 2] }))).toBe('teachable.err.files');
    expect(keyOf(() => readMetadata({ labels: ['a'], imageSize: 100000 }))).toBe('teachable.err.files');
  });

  const modelJson = (paths = ['./model.weights.bin']) =>
    enc(JSON.stringify({ format: 'layers-model', modelTopology: { class_name: 'Sequential' }, weightsManifest: [{ paths, weights: [{ name: 'w', shape: [2], dtype: 'float32' }] }] }));
  const metadataJson = enc(JSON.stringify({ packageName: '@teachablemachine/image', labels: ['yes', 'no'] }));
  const weights = new Uint8Array(8).fill(1);

  test('the zip from "Download my model", or the files inside it, give the same model', () => {
    const zip = zipSync({ 'my-model/model.json': modelJson(), 'my-model/metadata.json': metadataJson, 'my-model/model.weights.bin': weights, 'my-model/notes.txt': enc('x') });
    const fromZip = modelFromFiles([{ name: 'tm-my-image-model.zip', data: zip }]);
    const loose = modelFromFiles([
      { name: 'model.json', data: modelJson() },
      { name: 'metadata.json', data: metadataJson },
      { name: 'model.weights.bin', data: weights },
    ]);
    for (const parts of [fromZip, loose]) {
      expect(parts.metadata.labels).toEqual(['yes', 'no']);
      expect(parts.weightSpecs).toHaveLength(1);
      expect(new Uint8Array(parts.weightData)).toEqual(weights);
    }
    expect(fromZip.from).toBe('tm-my-image-model.zip');
  });

  test('missing files, damaged JSON and oversized zips are refused before TensorFlow.js sees them (QUAL 04)', () => {
    expect(keyOf(() => modelFromFiles([{ name: 'model.json', data: modelJson() }]))).toBe('teachable.err.files');
    expect(keyOf(() => modelFromFiles([{ name: 'model.json', data: modelJson() }, { name: 'metadata.json', data: metadataJson }]))).toBe('teachable.err.files');
    expect(keyOf(() => modelFromFiles([{ name: 'model.json', data: enc('{') }, { name: 'metadata.json', data: metadataJson }]))).toBe('teachable.err.files');
    expect(keyOf(() => modelFromFiles([{ name: 'model.zip', data: enc('not a zip') }]))).toBe('teachable.err.files');
    // A zip that would unpack to more than the limit is refused from its directory, before unpacking.
    const big = zipSync({ 'model.weights.bin': new Uint8Array(MAX_MODEL_BYTES + 1) });
    expect(keyOf(() => modelFromFiles([{ name: 'big.zip', data: big }]))).toBe('teachable.err.tooBig');
  });

  test('a link downloads model.json, metadata.json and the weights, from Teachable Machine only, without cookies', async () => {
    const asked: { url: string; init?: RequestInit }[] = [];
    const files: Record<string, Uint8Array> = { 'model.json': modelJson(), 'metadata.json': metadataJson, 'model.weights.bin': weights };
    const fakeFetch = async (url: string, init?: RequestInit) => {
      asked.push({ url, init });
      const name = url.split('/').pop()!;
      return files[name] ? new Response(files[name] as BodyInit) : new Response('', { status: 404 });
    };
    const parts = await modelFromLink('teachablemachine.withgoogle.com/models/abc', fakeFetch);
    expect(parts.from).toBe('https://teachablemachine.withgoogle.com/models/abc/');
    expect(asked.map((a) => a.url).sort()).toEqual([
      'https://teachablemachine.withgoogle.com/models/abc/metadata.json',
      'https://teachablemachine.withgoogle.com/models/abc/model.json',
      'https://teachablemachine.withgoogle.com/models/abc/model.weights.bin',
    ]);
    for (const a of asked) expect(a.init).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer' });

    // Weight paths come from model.json, so they cannot point somewhere else.
    files['model.json'] = modelJson(['../../evil/x.bin']);
    expect(await keyOfAsync(modelFromLink('https://teachablemachine.withgoogle.com/models/abc/', fakeFetch))).toBe('teachable.err.files');
    files['model.json'] = modelJson(['https://example.com/x.bin']);
    expect(await keyOfAsync(modelFromLink('https://teachablemachine.withgoogle.com/models/abc/', fakeFetch))).toBe('teachable.err.files');

    expect(await keyOfAsync(modelFromLink('https://teachablemachine.withgoogle.com/models/gone/', async () => new Response('', { status: 404 })))).toBe('teachable.err.notFound');
    expect(
      await keyOfAsync(
        modelFromLink('https://teachablemachine.withgoogle.com/models/abc/', async () => {
          throw new TypeError('offline');
        }),
      ),
    ).toBe('teachable.err.download');
    expect(await keyOfAsync(modelFromLink('https://example.com/models/abc/', fakeFetch))).toBe('teachable.err.link');
  });

  test('a model saved by TensorFlow.js loads from the files and predicts one score per label', async () => {
    tf.env().set('IS_TEST', true); // no advice to install the Node backend
    await tf.setBackend('cpu');
    // A tiny stand-in for a Teachable Machine model: 16 × 16 pictures, two labels.
    const model = tfl.sequential({ layers: [tfl.layers.flatten({ inputShape: [16, 16, 3] }), tfl.layers.dense({ units: 2, activation: 'softmax' })] });
    let saved: tf.io.ModelArtifacts | null = null;
    await model.save(tf.io.withSaveHandler(async (artifacts) => ((saved = artifacts), { modelArtifactsInfo: { dateSaved: new Date(), modelTopologyType: 'JSON' } })));
    const artifacts = saved! as tf.io.ModelArtifacts;
    const zip = zipSync({
      'model.json': enc(JSON.stringify({ format: 'layers-model', modelTopology: artifacts.modelTopology, weightsManifest: [{ paths: ['./model.weights.bin'], weights: artifacts.weightSpecs }] })),
      'metadata.json': enc(JSON.stringify({ packageName: '@teachablemachine/image', labels: ['thumbs up', 'thumbs down'], imageSize: 16 })),
      'model.weights.bin': new Uint8Array(artifacts.weightData as ArrayBuffer),
    });
    const parts: ModelParts = modelFromFiles([{ name: 'model.zip', data: zip }]);
    const loaded = await tfl.loadLayersModel(
      tf.io.fromMemory({ modelTopology: parts.modelTopology as object, weightSpecs: parts.weightSpecs as tf.io.WeightsManifestEntry[], weightData: parts.weightData }),
    );
    const scores = await (loaded.predict(tf.zeros([1, 16, 16, 3])) as tf.Tensor).data();
    const p = topPrediction(parts.metadata.labels, scores, 0);
    expect(p.scores.map((s) => s.label)).toEqual(['thumbs up', 'thumbs down']);
    expect(p.scores.reduce((n, s) => n + s.confidence, 0)).toBeGreaterThanOrEqual(99);
    loaded.dispose();
    model.dispose();
  });
});

type J = Record<string, unknown>;
const b = (type: string, fields: J = {}, inputs: J = {}, extra: J = {}): J => ({ block: { type, fields, inputs, ...extra } });

function workspace(blocks: J[], start: J | null, variables: J[] = [{ name: 'model', id: 'm', type: 'pico_teachable' }]): Blockly.Workspace {
  const ws = new Blockly.Workspace();
  Blockly.serialization.workspaces.load(
    { variables, blocks: { languageVersion: 0, blocks: [{ type: 'pico_start', x: 0, y: 0, inputs: start ? { DO: start } : {} }, ...blocks] } } as never,
    ws,
  );
  return ws;
}
const setupModel = (id = 'm', link = 'https://teachablemachine.withgoogle.com/models/bXy2kDNi/', y = 300): J => ({
  type: 'pico_setup_teachable',
  fields: { COMPONENT: { id }, LINK: link },
  x: 0,
  y,
});

describe('Teachable Machine blocks (BLK 06)', () => {
  // IF label = thumbs up AND confidence > 80 THEN led on ELSE led off, forever.
  const rule = () => {
    const label = b('pico_teachable_label', { COMPONENT: { id: 'm' } });
    const confidence = b('pico_teachable_confidence', { COMPONENT: { id: 'm' } });
    const test = b('logic_operation', { OP: 'AND' }, {
      A: b('logic_compare', { OP: 'EQ' }, { A: label, B: b('text', { TEXT: 'thumbs up' }) }),
      B: b('logic_compare', { OP: 'GT' }, { A: confidence, B: b('math_number', { NUM: 80 }) }),
    });
    const iff = b(
      'controls_if',
      {},
      { IF0: test, DO0: b('pico_output_onoff', { COMPONENT: { id: 'l' }, STATE: 'on' }), ELSE: b('pico_output_onoff', { COMPONENT: { id: 'l' }, STATE: 'off' }) },
      { extraState: { hasElse: true } },
    );
    return workspace(
      [setupModel(), { type: 'pico_setup_led', fields: { COMPONENT: { id: 'l' }, PIN: '11' }, x: 0, y: 400 }],
      b('pico_forever', {}, { DO: iff }),
      [
        { name: 'model', id: 'm', type: 'pico_teachable' },
        { name: 'led', id: 'l', type: 'pico_led' },
      ],
    );
  };

  test('the threshold rule stays in the blocks, and the model class comes before it is set up', () => {
    const p = generateProgram(rule());
    expect(p.code).toContain("if model.label() == 'thumbs up' and model.confidence() > 80:");
    const classAt = p.code.indexOf('class TeachableMachine:');
    expect(classAt).toBeGreaterThan(0);
    expect(classAt).toBeLessThan(p.code.indexOf('model = TeachableMachine()'));
    expect(p.code).toContain("print('\\x1e?tm', self.question)");
    // Imports from one module share a line.
    expect(p.code).toContain('from time import sleep, ticks_diff, ticks_ms');
    expect(p.code).toContain('import select\nimport sys');
    // The model has nothing on the Pico to switch off or release.
    expect(p.code).not.toMatch(/model\.(off|close)\(\)/);
    expect(p.components).toEqual([
      { name: 'model', type: 'teachable', pins: {}, link: 'https://teachablemachine.withgoogle.com/models/bXy2kDNi/' },
      { name: 'led', type: 'led', pins: { pin: 11 } },
    ]);
    expect(p.libraries).toEqual(['picozero']);
  });

  test('the class is only added to programs with a model, and user names do not clash with it', () => {
    const plain = workspace([], b('text_print', {}, { TEXT: b('text', { TEXT: 'hi' }) }), []);
    expect(generateProgram(plain).code).not.toContain('TeachableMachine');
    const ws = workspace([setupModel()], b('variables_set', { VAR: { id: 'v' } }, { VALUE: b('pico_teachable_label', { COMPONENT: { id: 'm' } }) }), [
      { name: 'model', id: 'm', type: 'pico_teachable' },
      { name: 'sys', id: 'v', type: '' },
    ]);
    const code = generateProgram(ws).code;
    expect(code).toMatch(/\nsys2 = model\.label\(\)/);
    expect(code).toContain('import sys\n');
  });

  test('one model only, and a link that is not Teachable Machine is a warning (AT 11)', () => {
    const profile = getProfile('pico');
    const keys = (ws: Blockly.Workspace) => validateWorkspace(ws, profile).map((p) => `${p.severity}:${p.key}`);
    const two = workspace([setupModel('m'), setupModel('n', '', 400)], null, [
      { name: 'model', id: 'm', type: 'pico_teachable' },
      { name: 'model2', id: 'n', type: 'pico_teachable' },
    ]);
    expect(keys(two)).toContain('error:problem.teachableOne');
    expect(keys(workspace([setupModel('m', 'https://example.com/m/')], null))).toContain('warning:problem.teachableLink');
    // An empty link is fine: the creator loads downloaded files instead.
    expect(keys(workspace([setupModel('m', '')], null)).filter((k) => k.includes('teachable'))).toEqual([]);
  });

  test('after the model block is deleted, another model can be added', () => {
    // The Add dialog refuses a second model if countComponents is not 0.
    const ws = workspace([setupModel()], null);
    expect(countComponents(ws, 'teachable')).toBe(1);
    ws.getBlocksByType('pico_setup_teachable', false)[0].dispose(false);
    // Blockly keeps the deleted component's variable, but it is not a model any more.
    expect(ws.getVariableMap().getVariablesOfType('pico_teachable').length).toBe(1);
    expect(countComponents(ws, 'teachable')).toBe(0);
    expect(generateProgram(ws).components).toEqual([]);
  });

  test('a label and a confidence are paired from when the answer came, not when the question was asked', () => {
    const code = generateProgram(rule()).code;
    const ask = code.slice(code.indexOf('  def ask(self):'), code.indexOf('  def read(self, part):'));
    // Set once, after waiting, so a slow answer (or none) does not split the pair.
    expect(ask.match(/self\.asked = ticks_ms\(\)/g)).toEqual(['self.asked = ticks_ms()']);
    expect(ask.indexOf('self.asked = ticks_ms()')).toBeGreaterThan(ask.indexOf('while self.poll.poll(1000):'));
  });
});
