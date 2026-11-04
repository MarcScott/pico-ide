/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// The Teachable Machine model part: loads the model, runs the camera, keeps
// the latest prediction, and answers the running program's requests for it.
//
// The camera only starts when the creator chooses Start camera. It stops on
// Stop camera, when the model's setup block goes from the Components list
// (deleted or disabled), when another project opens, and when the camera is
// unplugged, so it is never left on without its picture and Stop button.
// Pictures are read into a canvas in this page and never stored or sent
// anywhere (QUAL 03). TensorFlow.js is loaded the first time a model starts,
// not with the IDE.

import { signal } from '@preact/signals';
import { connection, consoleModel, generated, project } from './state';
import { t } from '../i18n';
import { teachableAnswer, teachableQuestion, FRESH_MS, type Prediction } from '../teachable/protocol';
import { modelFromFiles, modelFromLink, normaliseLink, TeachableError, type ModelParts } from '../teachable/source';
import type { LoadedModel } from '../teachable/model';

export type TeachableStatus =
  | { state: 'off' }
  | { state: 'loading' }
  | { state: 'on' }
  | { state: 'error'; key: string };

export const teachableStatus = signal<TeachableStatus>({ state: 'off' });
export const teachablePrediction = signal<Prediction | null>(null);
/** The model in use: where it came from and its labels. */
export const teachableModel = signal<{ from: string; labels: string[] } | null>(null);
/** A downloaded model the creator chose. Kept for this visit only, not saved in the project. */
export const chosenFiles = signal<ModelParts | null>(null);

/** How often to look at the camera. The program asks at most as often, so more would be wasted. */
const PREDICT_EVERY_MS = 100;

let model: LoadedModel | null = null;
let modelSource: ModelParts | null = null;
let stream: MediaStream | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let video: HTMLVideoElement | null = null;
let parking: HTMLDivElement | null = null;
let warnedThisRun = false;
/**
 * Goes up each time the camera stops or the project changes. A start that is
 * still waiting (for the model, or for the creator to answer the camera
 * permission prompt) checks it after each wait and gives up if it changed.
 */
let cameraRun = 0;

/**
 * The camera's video element. It stays in the page while the camera is on,
 * because a video taken out of the page stops; the panel borrows it to show
 * the picture and gives it back to a hidden holder.
 */
export function cameraVideo(): HTMLVideoElement {
  if (!video) {
    video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.className = 'teachable-camera';
    video.setAttribute('aria-hidden', 'true');
    parking = document.createElement('div');
    parking.className = 'teachable-parking';
    parking.appendChild(video);
    document.body.appendChild(parking);
  }
  return video;
}

/** Put the video back in its hidden holder when the panel closes. */
export function parkCameraVideo(): void {
  if (video && parking && video.parentElement !== parking) {
    parking.appendChild(video);
    if (stream) void video.play().catch(() => undefined);
  }
}

/** Read the model files the creator chose (the zip from "Download my model", or the files in it). */
export async function chooseModelFiles(files: File[]): Promise<void> {
  const projectId = project.value?.id;
  try {
    const read = await Promise.all(files.map(async (f) => ({ name: f.name, data: new Uint8Array(await f.arrayBuffer()) })));
    // Files chosen for one project are not given to the next one.
    if (project.value?.id !== projectId) return;
    chosenFiles.value = modelFromFiles(read);
    if (teachableStatus.value.state === 'error') teachableStatus.value = { state: 'off' };
    teachableModel.value = { from: chosenFiles.value.from, labels: chosenFiles.value.metadata.labels };
    if (stream) await switchModel(chosenFiles.value, cameraRun);
  } catch (err) {
    if (project.value?.id === projectId) fail(err);
  }
}

/** Forget the chosen files, so the link in the setup block is used again. */
export function forgetModelFiles(): void {
  chosenFiles.value = null;
  if (!stream) teachableModel.value = null;
}

/** Load the model (from chosen files, or else the link) and start the camera. */
export async function startCamera(link: string): Promise<void> {
  if (teachableStatus.value.state === 'loading' || teachableStatus.value.state === 'on') return;
  const run = ++cameraRun;
  // True once the camera was stopped or another project opened while this start waited.
  const stale = () => run !== cameraRun;
  teachableStatus.value = { state: 'loading' };
  try {
    const base = normaliseLink(link);
    // A model already downloaded from this link is used again, not downloaded twice.
    const parts = chosenFiles.value ?? (base && modelSource?.from === base ? modelSource : base ? await modelFromLink(base) : null);
    if (stale()) return;
    if (!parts) throw new TeachableError(link.trim() ? 'teachable.err.link' : 'teachable.err.noModel');
    if (!(await switchModel(parts, run))) return;
    if (!navigator.mediaDevices?.getUserMedia) throw new TeachableError('teachable.err.camera');
    let got: MediaStream;
    try {
      got = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
    } catch (err) {
      const name = (err as DOMException)?.name;
      throw new TeachableError(name === 'NotFoundError' || name === 'OverconstrainedError' ? 'teachable.err.noCamera' : 'teachable.err.camera');
    }
    if (stale()) {
      // The creator allowed the camera after it was no longer wanted: switch it straight off.
      for (const track of got.getTracks()) track.stop();
      return;
    }
    stream = got;
    for (const track of got.getVideoTracks()) track.addEventListener('ended', () => stopCamera({ state: 'error', key: 'teachable.err.cameraLost' }));
    const v = cameraVideo();
    v.srcObject = got;
    await v.play();
    if (stale()) return;
    teachableStatus.value = { state: 'on' };
    predictLoop();
  } catch (err) {
    if (stale()) return;
    stopCamera();
    fail(err);
  }
}

/** Stop the camera. The model stays loaded so it starts again quickly. */
export function stopCamera(next: TeachableStatus = { state: 'off' }): void {
  cameraRun++;
  if (timer) clearTimeout(timer);
  timer = null;
  for (const track of stream?.getTracks() ?? []) track.stop();
  stream = null;
  if (video) video.srcObject = null;
  teachablePrediction.value = null;
  teachableStatus.value = next;
}

/** Load the model unless it is already in use. False if the camera stopped or the project changed meanwhile. */
async function switchModel(parts: ModelParts, run: number): Promise<boolean> {
  if (model && modelSource === parts) return true;
  const { loadModel } = await import('../teachable/model');
  const next = await loadModel(parts);
  if (run !== cameraRun) {
    next.dispose();
    return false;
  }
  model?.dispose();
  model = next;
  modelSource = parts;
  teachableModel.value = { from: parts.from, labels: next.labels };
  return true;
}

function predictLoop(): void {
  timer = setTimeout(async () => {
    if (!stream || !model || !video) return;
    try {
      teachablePrediction.value = await model.predict(video);
    } catch {
      // A frame that cannot be read is skipped; the next one is tried.
    }
    if (stream) predictLoop();
  }, PREDICT_EVERY_MS);
}

function fail(err: unknown): void {
  const key = err instanceof TeachableError ? err.key : 'teachable.err.load';
  if (!(err instanceof TeachableError)) console.error(err);
  teachableStatus.value = { state: 'error', key };
}

/**
 * Answer a running program (connection.requestHandler). Without a recent
 * prediction the answer is an empty label, and the console says why, once
 * per run, so a creator is not left wondering why nothing happens.
 */
export function answerProgramRequest(request: string): string | null {
  const question = teachableQuestion(request);
  if (question === null) return null;
  const now = performance.now();
  const prediction = teachablePrediction.value;
  const fresh = prediction !== null && now - prediction.at <= FRESH_MS;
  if (!fresh && !warnedThisRun) {
    warnedThisRun = true;
    // A Python project has no Components list, so its camera cannot start.
    const why = project.value?.mode === 'python' ? 'teachable.cameraOffPython' : teachableStatus.value.state === 'on' ? 'teachable.notSeeing' : 'teachable.cameraOff';
    consoleModel.notice(t(why), 'warning');
  }
  return teachableAnswer(question, prediction, now);
}

/**
 * Connect the part to the IDE: answer program requests, and stop the camera
 * when its model leaves the Components list or another project opens.
 */
export function initTeachable(): void {
  connection.requestHandler = answerProgramRequest;
  connection.state.subscribe((state) => {
    if (state === 'running') warnedThisRun = false;
  });
  // The Components list shows the components of the generated program, so a
  // model whose setup block was deleted or disabled has no Stop camera button.
  // A Python project has no generated program, and no Components list.
  generated.subscribe((g) => {
    const busy = teachableStatus.value.state === 'on' || teachableStatus.value.state === 'loading';
    if (busy && !(g?.components ?? []).some((c) => c.type === 'teachable')) stopCamera();
  });
  let projectId = project.value?.id;
  project.subscribe((p) => {
    if (p?.id === projectId) return;
    projectId = p?.id;
    stopCamera();
    model?.dispose();
    model = null;
    modelSource = null;
    chosenFiles.value = null;
    teachableModel.value = null;
  });
}
