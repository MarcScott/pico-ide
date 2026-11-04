/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// A Teachable Machine model in the Components list: where the model comes
// from, the camera picture, and what the model sees, so creators can check
// it and copy its labels exactly into their blocks.

import { useEffect, useRef } from 'preact/hooks';
import { t } from '../i18n';
import { Button, Notice, chooseFiles } from './kit';
import {
  cameraVideo,
  chooseModelFiles,
  chosenFiles,
  forgetModelFiles,
  parkCameraVideo,
  startCamera,
  stopCamera,
  teachableModel,
  teachablePrediction,
  teachableStatus,
} from '../app/teachable';

export function TeachablePanel({ link }: { link: string }) {
  const status = teachableStatus.value;
  const prediction = teachablePrediction.value;
  const files = chosenFiles.value;
  const info = teachableModel.value;
  const host = useRef<HTMLDivElement>(null);
  const on = status.state === 'on';

  // Borrow the camera's video while this panel is open (see cameraVideo).
  useEffect(() => {
    if (!on || !host.current) return;
    host.current.appendChild(cameraVideo());
    void cameraVideo().play().catch(() => undefined);
    return () => parkCameraVideo();
  }, [on]);

  const source = files ? t('teachable.fromFiles', { name: files.from }) : link ? t('teachable.fromLink', { link }) : t('teachable.noModel');
  return (
    <div class="teachable">
      <p class="small" dir="auto">
        {source}{' '}
        {files && (
          <button type="button" class="link" onClick={() => forgetModelFiles()} disabled={on}>
            {link ? t('teachable.useLinkInstead') : t('teachable.forgetFiles')}
          </button>
        )}
      </p>
      <div class="panel-actions">
        {on ? (
          <Button icon="stop" label={t('teachable.stopCamera')} onClick={() => stopCamera()} />
        ) : (
          <Button variant="primary" icon="camera" label={status.state === 'loading' ? t('teachable.loading') : t('teachable.startCamera')} disabled={status.state === 'loading'} onClick={() => void startCamera(link)} />
        )}
        <Button
          icon="upload"
          label={t('teachable.useFiles')}
          disabled={status.state === 'loading'}
          onClick={async () => {
            const chosen = await chooseFiles('.zip,.json,.bin', true);
            if (chosen.length) await chooseModelFiles(chosen);
          }}
        />
      </div>
      {status.state === 'error' && <Notice kind="error">{t(status.key)}</Notice>}
      <div ref={host} class="teachable-video" hidden={!on} />
      {on && (
        <p class="teachable-sees" dir="auto">
          {prediction ? t('teachable.sees', { label: prediction.label, confidence: prediction.confidence }) : t('teachable.looking')}
        </p>
      )}
      {info && (
        <div class="small">
          {t('teachable.labels')}{' '}
          {info.labels.map((label, i) => (
            <code key={i} class="teachable-label" dir="auto">
              {label}
              {on && prediction ? ` ${prediction.scores[i]?.confidence ?? 0}%` : ''}
            </code>
          ))}
        </div>
      )}
      <p class="muted small">{t('teachable.privacy')}</p>
      <p class="muted small">{t('teachable.onlyWithIde')}</p>
    </div>
  );
}
