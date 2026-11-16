/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Where a Teachable Machine image model comes from, and checking its files
// before TensorFlow.js sees them.
//
// Teachable Machine exports an image model in two ways, both with the same
// three files:
//   - "Upload my model" gives a shareable link,
//     https://teachablemachine.withgoogle.com/models/<id>/, serving
//     model.json, metadata.json and the weights file it names. The files are
//     on Google's servers, so this needs the internet.
//   - "Download my model" gives a zip with the same files, which works offline.
// model.json is a TensorFlow.js layers model. metadata.json gives the labels
// in the order of the model's outputs, and the picture size (224 unless set).

import { unzipSync } from 'fflate';

export const TM_HOST = 'teachablemachine.withgoogle.com';
/** A Teachable Machine image model is about 2 MB; anything much bigger is not one. */
export const MAX_MODEL_BYTES = 30 * 1024 * 1024;

export class TeachableError extends Error {
  /** Translation key for the explanation. */
  constructor(readonly key: string, message = key) {
    super(message);
  }
}

export interface ModelMetadata {
  labels: string[];
  /** Width and height of the square picture the model looks at. */
  imageSize: number;
  grayscale: boolean;
}

/** Everything needed to make the model, checked, before TensorFlow.js is loaded. */
export interface ModelParts {
  modelTopology: unknown;
  weightSpecs: unknown[];
  weightData: ArrayBuffer;
  metadata: ModelMetadata;
  /** Where it came from, for the panel: the link, or the file name. */
  from: string;
}

/**
 * A Teachable Machine shareable link in its usual form,
 * https://teachablemachine.withgoogle.com/models/<id>/, or null if `text` is
 * not one. Links to model.json or metadata.json, and links without https://,
 * are accepted. Only Teachable Machine's own address is allowed.
 */
export function normaliseLink(text: string): string | null {
  let s = text.trim();
  if (!s) return null;
  if (s.startsWith(`${TM_HOST}/`)) s = `https://${s}`;
  let url: URL;
  try {
    url = new URL(s);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.hostname !== TM_HOST || url.port) return null;
  const m = /^\/models\/([A-Za-z0-9_-]+)\/?(?:model\.json|metadata\.json)?$/.exec(url.pathname);
  return m ? `https://${TM_HOST}/models/${m[1]}/` : null;
}

/** Check metadata.json. Pose and audio models have other package names and are refused. */
export function readMetadata(json: unknown): ModelMetadata {
  const m = json as { packageName?: unknown; labels?: unknown; imageSize?: unknown; grayscale?: unknown } | null;
  if (!m || typeof m !== 'object') throw new TeachableError('teachable.err.files');
  if (typeof m.packageName === 'string' && m.packageName !== '@teachablemachine/image') throw new TeachableError('teachable.err.notImage');
  if (!Array.isArray(m.labels) || m.labels.length === 0 || !m.labels.every((l) => typeof l === 'string')) {
    throw new TeachableError('teachable.err.files');
  }
  const size = m.imageSize === undefined ? 224 : Number(m.imageSize);
  if (!Number.isInteger(size) || size < 16 || size > 1024) throw new TeachableError('teachable.err.files');
  return { labels: m.labels as string[], imageSize: size, grayscale: m.grayscale === true };
}

interface WeightsGroup {
  paths: string[];
  weights: unknown[];
}

function readModelJson(json: unknown): { modelTopology: unknown; groups: WeightsGroup[] } {
  const m = json as { modelTopology?: unknown; weightsManifest?: unknown; format?: unknown } | null;
  const groups = m?.weightsManifest as WeightsGroup[] | undefined;
  const ok =
    !!m &&
    typeof m.modelTopology === 'object' &&
    (m.format === undefined || m.format === 'layers-model') &&
    Array.isArray(groups) &&
    groups.every((g) => Array.isArray(g?.paths) && g.paths.every((p) => typeof p === 'string') && Array.isArray(g.weights));
  if (!ok) throw new TeachableError('teachable.err.files');
  return { modelTopology: m!.modelTopology, groups: groups! };
}

const baseName = (path: string) => path.split(/[\\/]/).pop() ?? path;

function parseJson(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new TeachableError('teachable.err.files');
  }
}

/** Join the weight files in the order model.json lists them, as TensorFlow.js expects. */
function joinWeights(groups: WeightsGroup[], read: (path: string) => Uint8Array): ArrayBuffer {
  const parts = groups.flatMap((g) => g.paths.map(read));
  const total = parts.reduce((n, p) => n + p.length, 0);
  if (total > MAX_MODEL_BYTES) throw new TeachableError('teachable.err.tooBig');
  const out = new Uint8Array(total);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out.buffer;
}

/**
 * The model from files the creator chose: the zip Teachable Machine
 * downloads, or the files from inside it (model.json, metadata.json and the
 * weights file). Files are matched by name, ignoring folders.
 */
export function modelFromFiles(files: { name: string; data: Uint8Array }[]): ModelParts {
  const byName = new Map<string, Uint8Array>();
  let from = files.map((f) => f.name).join(', ');
  for (const f of files) {
    if (/\.zip$/i.test(f.name)) {
      from = f.name;
      for (const [path, data] of Object.entries(unzipModel(f.data))) byName.set(baseName(path), data);
    } else {
      byName.set(baseName(f.name), f.data);
    }
  }
  const modelJson = byName.get('model.json');
  const metadataJson = byName.get('metadata.json');
  if (!modelJson || !metadataJson) throw new TeachableError('teachable.err.files');
  const { modelTopology, groups } = readModelJson(parseJson(modelJson));
  const metadata = readMetadata(parseJson(metadataJson));
  const weightData = joinWeights(groups, (path) => {
    const data = byName.get(baseName(path));
    if (!data) throw new TeachableError('teachable.err.files');
    return data;
  });
  return { modelTopology, weightSpecs: groups.flatMap((g) => g.weights), weightData, metadata, from };
}

/** Unzip only the files a model needs, refusing anything too big before it is unpacked (QUAL 04). */
function unzipModel(data: Uint8Array): Record<string, Uint8Array> {
  let total = 0;
  try {
    return unzipSync(data, {
      filter: (file) => {
        if (!/(^|\/)(model\.json|metadata\.json|[^/]+\.bin)$/.test(file.name)) return false;
        total += file.originalSize;
        if (total > MAX_MODEL_BYTES) throw new TeachableError('teachable.err.tooBig');
        return true;
      },
    });
  } catch (err) {
    if (err instanceof TeachableError) throw err;
    throw new TeachableError('teachable.err.files');
  }
}

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

/**
 * Download a model from its shareable link. Only Teachable Machine's
 * address is contacted (it redirects to Google Cloud Storage). No cookies
 * or referrer are sent, so Google is not told which page asked.
 */
export async function modelFromLink(link: string, fetchFn: Fetch = fetch): Promise<ModelParts> {
  const base = normaliseLink(link);
  if (!base) throw new TeachableError('teachable.err.link');
  const get = async (path: string): Promise<Uint8Array> => {
    const url = new URL(path, base).href;
    // Weight paths come from model.json, so keep them inside the model's folder.
    if (!url.startsWith(base)) throw new TeachableError('teachable.err.files');
    let res: Response;
    try {
      res = await fetchFn(url, { credentials: 'omit', referrerPolicy: 'no-referrer' });
    } catch {
      throw new TeachableError('teachable.err.download');
    }
    if (res.status === 404) throw new TeachableError('teachable.err.notFound');
    if (!res.ok) throw new TeachableError('teachable.err.download');
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length > MAX_MODEL_BYTES) throw new TeachableError('teachable.err.tooBig');
    return bytes;
  };
  const [modelJson, metadataJson] = await Promise.all([get('model.json'), get('metadata.json')]);
  const { modelTopology, groups } = readModelJson(parseJson(modelJson));
  const metadata = readMetadata(parseJson(metadataJson));
  const files = new Map<string, Uint8Array>();
  for (const path of groups.flatMap((g) => g.paths)) files.set(path, await get(path));
  const weightData = joinWeights(groups, (path) => files.get(path)!);
  return { modelTopology, weightSpecs: groups.flatMap((g) => g.weights), weightData, metadata, from: base };
}
