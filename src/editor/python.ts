/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// CodeMirror 6 setup for MicroPython (PY 01, PY 03). The editor is always
// left to right, whatever the interface direction (L10N 03).

import { EditorState, StateEffect, StateField, type Extension } from '@codemirror/state';
import {
  Decoration,
  EditorView,
  crosshairCursor,
  drawSelection,
  dropCursor,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
  rectangularSelection,
  type DecorationSet,
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search';
import {
  bracketMatching,
  defaultHighlightStyle,
  foldGutter,
  foldKeymap,
  indentOnInput,
  indentUnit,
  syntaxHighlighting,
} from '@codemirror/language';
import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  completionKeymap,
  type Completion,
  type CompletionContext,
  type CompletionResult,
} from '@codemirror/autocomplete';
import { python, localCompletionSource } from '@codemirror/lang-python';
import { MICROPYTHON_MEMBERS, MICROPYTHON_GLOBALS } from './micropython-api';

// ---------------------------------------------------------------- error line highlight

const setErrorLine = StateEffect.define<number | null>();
const errorLineField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(deco, tr) {
    deco = deco.map(tr.changes);
    for (const e of tr.effects) {
      if (e.is(setErrorLine)) {
        if (e.value === null || e.value < 1 || e.value > tr.state.doc.lines) deco = Decoration.none;
        else deco = Decoration.set([Decoration.line({ class: 'cm-errorLine' }).range(tr.state.doc.line(e.value).from)]);
      }
    }
    if (tr.docChanged) deco = Decoration.none;
    return deco;
  },
  provide: (f) => EditorView.decorations.from(f),
});

/** Highlight a line (for example where an error happened) and scroll to it. */
export function showErrorLine(view: EditorView, line: number | null): void {
  const effects: StateEffect<unknown>[] = [setErrorLine.of(line)];
  if (line && line >= 1 && line <= view.state.doc.lines) {
    const pos = view.state.doc.line(line).from;
    effects.push(EditorView.scrollIntoView(pos, { y: 'center' }));
    view.dispatch({ effects, selection: { anchor: pos } });
    view.focus();
  } else {
    view.dispatch({ effects });
  }
}

const setHighlightRange = StateEffect.define<{ from: number; to: number } | null>();
const highlightRangeField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(deco, tr) {
    deco = deco.map(tr.changes);
    for (const e of tr.effects) {
      if (e.is(setHighlightRange)) {
        if (!e.value) deco = Decoration.none;
        else {
          const ranges = [];
          for (let l = e.value.from; l <= e.value.to && l <= tr.state.doc.lines; l++) {
            ranges.push(Decoration.line({ class: 'cm-blockLine' }).range(tr.state.doc.line(l).from));
          }
          deco = Decoration.set(ranges);
        }
      }
    }
    return deco;
  },
  provide: (f) => EditorView.decorations.from(f),
});

/** Highlight lines that came from the selected block (preview). */
export function highlightLines(view: EditorView, lines: number[]): void {
  if (!lines.length) {
    view.dispatch({ effects: setHighlightRange.of(null) });
    return;
  }
  const from = Math.min(...lines);
  const to = Math.max(...lines);
  const pos = view.state.doc.line(Math.min(from, view.state.doc.lines)).from;
  view.dispatch({ effects: [setHighlightRange.of({ from, to }), EditorView.scrollIntoView(pos, { y: 'nearest' })] });
}

// ---------------------------------------------------------------- completion

function micropythonCompletions(context: CompletionContext): CompletionResult | null {
  const member = context.matchBefore(/[A-Za-z_][\w]*\.[\w]*/);
  if (member) {
    const [obj, partial] = member.text.split('.');
    const members = MICROPYTHON_MEMBERS[obj];
    if (!members) return null;
    return {
      from: member.from + obj.length + 1,
      options: members,
      validFor: /^\w*$/,
    };
  }
  const word = context.matchBefore(/[A-Za-z_]\w*/);
  if (!word || (word.from === word.to && !context.explicit)) return null;
  return { from: word.from, options: MICROPYTHON_GLOBALS, validFor: /^\w*$/ };
}

// ---------------------------------------------------------------- editor

export interface EditorOptions {
  doc: string;
  readOnly?: boolean;
  ariaLabel: string;
  onChange?: (doc: string) => void;
}

function baseExtensions(opts: EditorOptions): Extension[] {
  const extensions: Extension[] = [
    lineNumbers(),
    highlightActiveLineGutter(),
    highlightSpecialChars(),
    foldGutter(),
    drawSelection(),
    EditorState.allowMultipleSelections.of(true),
    syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
    bracketMatching(),
    highlightSelectionMatches(),
    python(),
    indentUnit.of('    '),
    EditorState.tabSize.of(4),
    errorLineField,
    highlightRangeField,
    EditorView.contentAttributes.of({ 'aria-label': opts.ariaLabel, dir: 'ltr', spellcheck: 'false', autocapitalize: 'off', autocorrect: 'off' }),
    EditorView.editorAttributes.of({ dir: 'ltr' }),
  ];
  if (opts.readOnly) {
    extensions.push(EditorState.readOnly.of(true), EditorView.editable.of(false), keymap.of([...defaultKeymap, ...searchKeymap]));
  } else {
    extensions.push(
      history(),
      dropCursor(),
      indentOnInput(),
      closeBrackets(),
      rectangularSelection(),
      crosshairCursor(),
      highlightActiveLine(),
      autocompletion({ override: [micropythonCompletions, localCompletionSource] }),
      keymap.of([
        ...closeBracketsKeymap,
        ...defaultKeymap,
        ...searchKeymap,
        ...historyKeymap,
        ...foldKeymap,
        ...completionKeymap,
        // Tab indents; Escape then Tab moves focus out, so keyboard users are not trapped.
        indentWithTab,
      ]),
    );
    if (opts.onChange) {
      const onChange = opts.onChange;
      extensions.push(EditorView.updateListener.of((u) => u.docChanged && onChange(u.state.doc.toString())));
    }
  }
  return extensions;
}

export function createEditor(parent: HTMLElement, opts: EditorOptions): EditorView {
  return new EditorView({ parent, state: EditorState.create({ doc: opts.doc, extensions: baseExtensions(opts) }) });
}

/** Replace the document without adding to undo history (used for previews). */
export function setDoc(view: EditorView, doc: string): void {
  if (view.state.doc.toString() === doc) return;
  view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: doc } });
}

/** A new state for switching files; each file keeps its own undo history. */
export function newState(opts: EditorOptions): EditorState {
  return EditorState.create({ doc: opts.doc, extensions: baseExtensions(opts) });
}

export type { Completion };
