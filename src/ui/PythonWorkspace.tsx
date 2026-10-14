/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Python editing (PY 01): one CodeMirror view, one state per file so each
// file keeps its own undo history. Errors from the Pico highlight the line.

import { useEffect, useRef } from 'preact/hooks';
import type { EditorState } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { activeFile, project, reveal } from '../app/state';
import { setFileContent } from '../app/projects';
import { createEditor, newState, showErrorLine } from '../editor/python';
import { t } from '../i18n';
import { Icon } from './kit';

export function PythonWorkspace() {
  const p = project.value!;
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const states = useRef(new Map<string, EditorState>());
  const current = useRef<string>('');

  const stateFor = (path: string): EditorState => {
    let s = states.current.get(path);
    if (!s) {
      const file = project.value?.files.find((f) => f.path === path);
      s = newState({
        doc: file?.content ?? '',
        ariaLabel: t('editor.ariaLabel', { name: path }),
        onChange: (doc) => setFileContent(path, doc),
      });
      states.current.set(path, s);
    }
    return s;
  };

  useEffect(() => {
    const path = activeFile.value;
    view.current = createEditor(host.current!, { doc: '', ariaLabel: t('editor.ariaLabel', { name: path }) });
    view.current.setState(stateFor(path));
    current.current = path;
    return () => view.current?.destroy();
  }, []);

  // Switch files, keeping each file's editor state.
  useEffect(() => {
    const v = view.current;
    if (!v) return;
    const path = activeFile.value;
    if (path === current.current) return;
    states.current.set(current.current, v.state);
    const exists = project.value?.files.some((f) => f.path === path);
    if (!exists) return;
    v.setState(stateFor(path));
    current.current = path;
  }, [activeFile.value]);

  // Drop cached states for files that were renamed or deleted.
  useEffect(() => {
    const names = new Set(p.files.map((f) => f.path));
    for (const key of [...states.current.keys()]) if (!names.has(key)) states.current.delete(key);
    if (!names.has(current.current) && p.files.length) activeFile.value = p.entry;
  }, [p.files.map((f) => f.path).join('\n')]);

  // Go to the line where an error happened (PY 02).
  useEffect(() => {
    const r = reveal.value;
    if (!r || !('file' in r)) return;
    if (!project.value?.files.some((f) => f.path === r.file)) return;
    if (activeFile.value !== r.file) activeFile.value = r.file;
    queueMicrotask(() => view.current && showErrorLine(view.current, r.line));
  }, [reveal.value]);

  return (
    <div class="python-workspace">
      <div class="file-tabs" role="tablist" aria-label={t('editor.openFiles')}>
        {p.files.map((f) => (
          <button
            key={f.path}
            type="button"
            role="tab"
            aria-selected={f.path === activeFile.value}
            class="file-tab"
            onClick={() => (activeFile.value = f.path)}
          >
            {f.path === p.entry && <Icon name="star" size={14} />}
            <span dir="ltr">{f.path}</span>
          </button>
        ))}
      </div>
      <div class="code-host" ref={host} dir="ltr" />
      <p class="editor-hint muted small">{t('editor.keyboardHint')}</p>
    </div>
  );
}
