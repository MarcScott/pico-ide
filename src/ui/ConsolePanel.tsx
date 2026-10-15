/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Console (RUN 06, PY 02): program output, errors with explanations and
// links to the line that failed, and an input line. When the Pico is idle
// the input runs MicroPython commands; while a program runs it answers
// input() prompts. IDE protocol traffic never appears here.

import { useEffect, useRef, useState } from 'preact/hooks';
import { catalogue, connection, consoleModel, reveal, settings } from '../app/state';
import type { ConsoleEntry, ErrorEntry } from '../app/console';
import { t } from '../i18n';
import { Button, Icon } from './kit';
import { consoleInput, installLibrary, restartRuntime } from '../app/board';
import { saveSettings } from '../app/settings';
import { openFirmwareGuide } from './dialogs/firmware';
import { EllieDee } from './EllieDee';
import { ellie } from '../app/ellie';

export function ConsolePanel() {
  const entries = consoleModel.entries.value;
  const out = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  useEffect(() => {
    const el = out.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [entries]);
  const state = connection.state.value;
  return (
    <section class="console" aria-labelledby="console-title">
      <ResizeHandle />
      <div class="console-header">
        <h2 id="console-title">{t('console.title')}</h2>
        <div class="console-actions">
          <Button variant="quiet" icon="copy" label={t('console.copy')} onClick={() => void navigator.clipboard?.writeText(consoleModel.text())} />
          <Button variant="quiet" icon="trash" label={t('console.clear')} onClick={() => consoleModel.clear()} />
        </div>
      </div>
      <div class="console-body">
        <div
          ref={out}
          class="console-output"
          role="log"
          aria-live="off"
          aria-label={t('console.outputLabel')}
          tabIndex={0}
          dir="ltr"
          onScroll={(e) => {
            const el = e.currentTarget as HTMLDivElement;
            stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
          }}
        >
          {entries.length === 0 && <p class="console-empty" dir="auto">{t('console.empty')}</p>}
          {entries.map((e) => (
            <Entry key={e.id} entry={e} />
          ))}
        </div>
        <EllieDee />
      </div>
      <ConsoleInput running={state === 'running'} ready={state === 'ready'} />
    </section>
  );
}

function Entry({ entry }: { entry: ConsoleEntry }) {
  if (entry.type === 'text') return <span class={`out out-${entry.kind}`}>{entry.text}</span>;
  return <ErrorBlock entry={entry} />;
}

function ErrorBlock({ entry }: { entry: ErrorEntry }) {
  const ex = entry.explanation;
  const lib = ex?.action?.kind === 'install-library' ? catalogue.value?.packages.find((p) => p.id === (ex.action as { id: string }).id) : undefined;
  return (
    <div class="console-error" role="group" aria-label={t('console.errorGroup')}>
      <pre class="traceback">{entry.traceback.replace(/\r\n/g, '\n').trimEnd()}</pre>
      {entry.frames.some((f) => f.file) && (
        <div class="frame-links" dir="auto">
          {entry.frames
            .filter((f) => f.file)
            .reverse()
            .map((f, i) => (
              <button
                key={i}
                type="button"
                class="link"
                onClick={() => {
                  if (entry.fromBlocks) {
                    reveal.value = { file: 'main.py', line: f.line };
                  } else {
                    reveal.value = { file: f.file!, line: f.line };
                  }
                }}
              >
                {entry.fromBlocks ? t('console.showBlock', { line: f.line }) : t('console.goToLine', { file: f.file!, line: f.line })}
              </button>
            ))}
        </div>
      )}
      {ex && (
        <div class="explanation" dir="auto">
          <Icon name="help" />
          <div>
            <strong>{t('console.whatItMeans')}</strong> {t(ex.key, ex.params)}
            {lib && (
              <div>
                <Button variant="primary" icon="download" label={t('console.installLibrary', { name: lib.name })} onClick={() => void installLibrary(lib)} />
              </div>
            )}
            {ex.action?.kind === 'firmware-help' && <Button label={t('firmware.open')} onClick={() => void openFirmwareGuide()} />}
            {ex.action?.kind === 'restart' && <Button label={t('run.restart')} onClick={() => void restartRuntime()} />}
          </div>
        </div>
      )}
    </div>
  );
}

function ConsoleInput({ running, ready }: { running: boolean; ready: boolean }) {
  const [value, setValue] = useState('');
  const [pending, setPending] = useState<string[]>([]);
  const history = useRef<string[]>([]);
  const position = useRef(-1);
  const disabled = !running && !ready;
  const continuing = pending.length > 0;

  const submit = (e: Event) => {
    e.preventDefault();
    const line = value;
    setValue('');
    position.current = -1;
    if (running) {
      void consoleInput(line);
      return;
    }
    // Lines ending in ":" start a block; an empty line finishes it, as in the REPL.
    if (continuing) {
      if (line.trim() === '') {
        const source = pending.join('\n');
        setPending([]);
        history.current.unshift(source);
        void consoleInput(source);
      } else {
        setPending([...pending, line]);
      }
      return;
    }
    if (!line.trim()) return;
    if (/:\s*(#.*)?$/.test(line)) {
      setPending([line]);
      return;
    }
    history.current.unshift(line);
    void consoleInput(line);
  };

  const onKey = (e: KeyboardEvent) => {
    if (running) return;
    if (e.key === 'ArrowUp' && history.current.length) {
      e.preventDefault();
      position.current = Math.min(position.current + 1, history.current.length - 1);
      setValue(history.current[position.current]);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      position.current = Math.max(position.current - 1, -1);
      setValue(position.current >= 0 ? history.current[position.current] : '');
    } else if (e.key === 'Tab' && continuing && !e.shiftKey && value.trim() === '') {
      e.preventDefault();
      setValue(value + '    ');
    }
  };

  // Only ask for an answer when the program seems to be waiting at an input() prompt.
  const asking = running && ellie.asking.value;
  const label = asking ? t('console.inputAsking') : running ? t('console.inputRunning') : ready ? t('console.inputReady') : t('console.inputDisconnected');
  return (
    <form class={`console-input${asking ? ' asking' : ''}`} onSubmit={submit} dir="ltr">
      <span class="prompt" aria-hidden="true">
        {running ? '›' : continuing ? '...' : '>>>'}
      </span>
      <label class="sr-only" htmlFor="console-input">
        {label}
      </label>
      <input
        id="console-input"
        type="text"
        value={value}
        disabled={disabled}
        placeholder={label}
        autocomplete="off"
        spellcheck={false}
        onInput={(e) => setValue((e.target as HTMLInputElement).value)}
        onKeyDown={onKey}
      />
      <Button type="submit" variant="plain" label={running ? t('console.send') : t('console.runCommand')} disabled={disabled} />
    </form>
  );
}

function ResizeHandle() {
  const start = useRef<{ y: number; h: number } | null>(null);
  const setHeight = (h: number) => {
    const clamped = Math.max(100, Math.min(window.innerHeight * 0.7, h));
    void saveSettings({ ...settings.value, consoleHeight: Math.round(clamped) });
  };
  return (
    <div
      class="resize-handle"
      role="separator"
      aria-orientation="horizontal"
      aria-label={t('console.resize')}
      aria-valuenow={settings.value.consoleHeight}
      aria-valuemin={100}
      tabIndex={0}
      onPointerDown={(e) => {
        start.current = { y: e.clientY, h: settings.value.consoleHeight };
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (start.current) setHeight(start.current.h + (start.current.y - e.clientY));
      }}
      onPointerUp={() => (start.current = null)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowUp') setHeight(settings.value.consoleHeight + 20);
        if (e.key === 'ArrowDown') setHeight(settings.value.consoleHeight - 20);
      }}
    />
  );
}
