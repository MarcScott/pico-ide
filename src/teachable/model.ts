/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Runs a Teachable Machine image model in the browser with TensorFlow.js.
//
// This module is only imported with import(), when a creator starts a
// model's camera (src/app/teachable.ts), so TensorFlow.js is a separate file
// that the IDE does not load at start-up.
//
// Each picture is prepared as @teachablemachine/image 0.8.5 prepares it
// (src/utils/canvas.ts and src/utils/tf.ts in that package): the middle
// square of the camera picture, scaled to the model's size and mirrored like
// its webcam example, then pixel values from 0–255 turned into -1 to 1 by
// dividing by 127 and taking away 1. Camera pictures never leave the browser.

import * as tf from '@tensorflow/tfjs-core';
import '@tensorflow/tfjs-backend-cpu';
import '@tensorflow/tfjs-backend-webgl';
import { loadLayersModel, type LayersModel } from '@tensorflow/tfjs-layers';
import type { ModelParts } from './source';
import { TeachableError } from './source';
import { topPrediction, type Prediction } from './protocol';

export interface LoadedModel {
  labels: string[];
  /** Predict from the camera's current picture. */
  predict(video: HTMLVideoElement): Promise<Prediction | null>;
  dispose(): void;
}

let backendReady: Promise<void> | null = null;

/** WebGL is much faster; the CPU works everywhere, slowly. */
function chooseBackend(): Promise<void> {
  backendReady ??= (async () => {
    try {
      if (await tf.setBackend('webgl')) return;
    } catch {
      // Fall back below.
    }
    await tf.setBackend('cpu');
  })();
  return backendReady;
}

export async function loadModel(parts: ModelParts): Promise<LoadedModel> {
  await chooseBackend();
  let model: LayersModel;
  try {
    model = await loadLayersModel(
      tf.io.fromMemory({ modelTopology: parts.modelTopology as object, weightSpecs: parts.weightSpecs as tf.io.WeightsManifestEntry[], weightData: parts.weightData }),
    );
  } catch (err) {
    throw new TeachableError('teachable.err.load', String((err as Error)?.message ?? err));
  }
  const { labels, imageSize: size, grayscale } = parts.metadata;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;

  return {
    labels,
    async predict(video) {
      const w = video.videoWidth;
      const h = video.videoHeight;
      if (!w || !h) return null;
      const side = Math.min(w, h);
      ctx.save();
      ctx.translate(size, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(video, (w - side) / 2, (h - side) / 2, side, side, 0, 0, size, size);
      ctx.restore();
      const scores = tf.tidy(() => {
        let pixels: tf.Tensor3D = tf.cast(tf.browser.fromPixels(canvas), 'float32');
        if (grayscale) pixels = tf.expandDims(tf.sum(tf.mul(pixels, [0.2989, 0.587, 0.114]), -1), -1);
        const input = tf.sub(tf.div(tf.expandDims(pixels, 0), 127), 1);
        return model.predict(input) as tf.Tensor;
      });
      try {
        return topPrediction(labels, await scores.data(), performance.now());
      } finally {
        scores.dispose();
      }
    },
    dispose() {
      model.dispose();
    },
  };
}
