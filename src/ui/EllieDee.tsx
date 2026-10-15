/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Ellie-Dee at the end of the console (UX 05): she repeats the program's
// latest output in a speech bubble, and her pose shows what the Pico is
// doing. The console is the full record and the only part announced to
// screen readers, so she is hidden from them.

import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { ellie } from '../app/ellie';
import { settings } from '../app/state';
import { t } from '../i18n';
import { drawEllie } from './ellie/drawing';

export function EllieDee() {
  const s = settings.value;
  const mood = ellie.mood.value;
  const bubble = ellie.bubble.value;
  const stale = ellie.stale.value;
  const art = useMemo(() => drawEllie(mood), [mood]);
  const text = useRef<HTMLParagraphElement>(null);
  const [more, setMore] = useState(false);
  useLayoutEffect(() => {
    const el = text.current;
    setMore(!!el && el.scrollHeight > el.clientHeight + 1);
  }, [bubble?.text, bubble?.appearance]);
  if (!s.ellie) return null;
  return (
    <div class={`ellie${s.ellieMotion ? ' animate' : ''}`} aria-hidden="true" data-mood={mood}>
      {bubble && (
        <div key={bubble.appearance} class={`ellie-bubble ellie-${bubble.kind}${stale ? ' stale' : ''}`}>
          <p ref={text} class="ellie-text" dir="auto">
            {bubble.text}
          </p>
          {more && <p class="ellie-more">{t('ellie.more')}</p>}
          <svg class="ellie-tail" viewBox="0 0 46 20" preserveAspectRatio="none" focusable="false">
            <path class="tf" d="M0 0H24L45 19Z" />
            <path class="ts" d="M0 0L45 19L24 0" />
          </svg>
        </div>
      )}
      <div class="ellie-figure" dangerouslySetInnerHTML={{ __html: art }} />
    </div>
  );
}
