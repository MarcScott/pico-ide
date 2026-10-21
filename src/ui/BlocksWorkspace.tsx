/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Blocks editing with a generated, read-only Python preview (MODE 01) and a
// list of problems. The saved workspace is the authoritative program.

import { useEffect, useRef, useState } from 'preact/hooks';
import * as Blockly from 'blockly/core';
import type { EditorView } from '@codemirror/view';
import { batch } from '@preact/signals';
import { generated, problems, project, reveal, settings } from '../app/state';
import { updateProject, openPythonCopy, pythonCopyOf } from '../app/projects';
import { injectWorkspace, ensureStartBlock } from '../blocks/workspace';
import { generateProgram } from '../blocks/generator';
import { validateWorkspace, showProblemsOnBlocks, type Problem } from '../blocks/validate';
import { setActiveProfile, getActiveProfile } from '../blocks/fields';
import { activeWorkspace } from '../blocks/active';
import { BLOCK_LIBRARIES, BY_SETUP_BLOCK, COMPONENT_TYPES } from '../blocks/components';
import { createEditor, highlightLines, setDoc } from '../editor/python';
import { t, locale } from '../i18n';
import { blocksDirection } from '../app/settings';
import { Button, Icon, Notice } from './kit';
import { problemText } from './dialogs/run';
import { openAddComponent, openComponentHelp } from './dialogs/components';
import { saveSettings } from '../app/settings';
import { unknownBlockTypes } from '../blocks/compat';
import type { Dependency } from '../project/model';

const GENERATE_DELAY_MS = 120;

export function BlocksWorkspace() {
  const p = project.value!;
  const unknown = unknownBlockTypes(p.blocks);
  if (unknown.length) {
    return (
      <div class="workspace-message">
        <Notice kind="error" title={t('blocks.unknown.title')}>
          {t('blocks.unknown.message', { types: unknown.join(', ') })}
        </Notice>
        <p>{t('blocks.unknown.safe')}</p>
      </div>
    );
  }
  // Re-create the workspace when the language or block direction changes.
  return <BlocksEditor key={`${locale.value}-${blocksDirection()}`} />;
}

function BlocksEditor() {
  const host = useRef<HTMLDivElement>(null);
  const previewHost = useRef<HTMLDivElement>(null);
  const preview = useRef<EditorView | null>(null);
  const ws = useRef<Blockly.WorkspaceSvg | null>(null);
  const previewOpen = settings.value.previewOpen;
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    const p = project.value!;
    setActiveProfile(p.board);
    const workspace = injectWorkspace(host.current!, {
      rtl: blocksDirection() === 'rtl',
      media: 'blockly-media/',
      onAddComponent: (typeId) => void openAddComponent(typeId),
    });
    ws.current = workspace;
    activeWorkspace.value = workspace;
    Blockly.Events.disable();
    try {
      if (p.blocks) Blockly.serialization.workspaces.load(p.blocks as never, workspace);
    } catch (err) {
      console.error(err);
    } finally {
      Blockly.Events.enable();
    }
    ensureStartBlock(workspace);
    // Disable stacks that are not attached to a top-level block (BLK 07).
    // Blockly's disableOrphans listener only handles later moves, so apply
    // its reason ('ORPHANED_BLOCK', not exported by Blockly) after loading.
    Blockly.Events.disable();
    try {
      for (const b of workspace.getTopBlocks(false)) {
        if (b.outputConnection || b.previousConnection) {
          for (let x: Blockly.Block | null = b; x; x = x.getNextBlock()) x.setDisabledReason(true, 'ORPHANED_BLOCK');
        }
      }
    } finally {
      Blockly.Events.enable();
    }

    let timer: ReturnType<typeof setTimeout> | null = null;
    const regenerate = () => {
      const program = generateProgram(workspace);
      const found: Problem[] = validateWorkspace(workspace, getActiveProfile());
      showProblemsOnBlocks(workspace, found, t);
      batch(() => {
        generated.value = program;
        problems.value = found;
      });
      if (preview.current) setDoc(preview.current, program.code);
      // Record the libraries the blocks use, such as picozero and micropython-ssd1306 (PKG 05).
      const deps: Dependency[] = program.libraries.flatMap((m) => (BLOCK_LIBRARIES[m] ? [BLOCK_LIBRARIES[m]] : []));
      const fromBlocks = (d: Dependency) => Object.values(BLOCK_LIBRARIES).some((l) => l.name === d.name);
      const cur = project.value!;
      const sameDeps = JSON.stringify(cur.dependencies.filter(fromBlocks)) === JSON.stringify(deps);
      const sameComponents = JSON.stringify(cur.components) === JSON.stringify(program.components);
      if (!sameDeps || !sameComponents) {
        updateProject(
          (x) => ({
            ...x,
            components: program.components,
            dependencies: sameDeps ? x.dependencies : [...x.dependencies.filter((d) => !fromBlocks(d)), ...deps],
          }),
          { touch: false },
        );
      }
    };
    regenerate();

    const listener = (e: Blockly.Events.Abstract) => {
      if (e.type === Blockly.Events.SELECTED) {
        setSelected((e as Blockly.Events.Selected).newElementId ?? null);
        return;
      }
      if (e.isUiEvent) return;
      // Save the authoritative workspace state (PROJ 02).
      const state = Blockly.serialization.workspaces.save(workspace);
      updateProject((x) => ({ ...x, blocks: state }));
      if (timer) clearTimeout(timer);
      timer = setTimeout(regenerate, GENERATE_DELAY_MS);
    };
    workspace.addChangeListener(listener);

    const resize = new ResizeObserver(() => Blockly.svgResize(workspace));
    resize.observe(host.current!);

    return () => {
      if (timer) clearTimeout(timer);
      resize.disconnect();
      workspace.removeChangeListener(listener);
      activeWorkspace.value = null;
      workspace.dispose();
    };
  }, []);

  // Python preview, read-only and left to right.
  useEffect(() => {
    if (!previewOpen) return;
    preview.current = createEditor(previewHost.current!, {
      doc: generated.value?.code ?? '',
      readOnly: true,
      ariaLabel: t('preview.ariaLabel'),
    });
    return () => {
      preview.current?.destroy();
      preview.current = null;
    };
  }, [previewOpen]);

  // Show the lines generated by the selected block.
  useEffect(() => {
    const v = preview.current;
    const gen = generated.value;
    if (!v || !gen) return;
    if (!selected) return highlightLines(v, []);
    const block = ws.current?.getBlockById(selected);
    const ids = new Set(block ? block.getDescendants(false).map((b) => b.id) : [selected]);
    const lines: number[] = [];
    gen.lineBlocks.forEach((id, i) => id && ids.has(id) && lines.push(i + 1));
    highlightLines(v, lines);
  }, [selected, generated.value]);

  // Jump to the block behind an error or a problem (BLK 10).
  useEffect(() => {
    const r = reveal.value;
    const workspace = ws.current;
    if (!r || !workspace) return;
    let id: string | null | undefined = null;
    if ('blockId' in r) id = r.blockId;
    else if (r.file === 'main.py') id = generated.value?.lineBlocks[r.line - 1];
    if (!id) return;
    const block = workspace.getBlockById(id) as Blockly.BlockSvg | null;
    if (!block) return;
    workspace.centerOnBlock(id);
    Blockly.getFocusManager().focusNode(block);
  }, [reveal.value]);

  const list = problems.value;
  const hasCopy = pythonCopyOf(project.value!.id) !== undefined;
  const errors = list.filter((x) => x.severity === 'error');
  const warnings = list.filter((x) => x.severity === 'warning');
  return (
    <div class={`blocks-workspace${previewOpen ? ' with-preview' : ''}`}>
      <div class="blockly-host" ref={host} aria-label={t('blocks.ariaLabel')} />
      {previewOpen ? (
        <section class="preview" aria-labelledby="preview-title">
          <div class="preview-header">
            <h2 id="preview-title">{t('preview.title')}</h2>
            <Button variant="quiet" class="icon-only" icon="close" aria-label={t('preview.hide')} onClick={() => void saveSettings({ ...settings.value, previewOpen: false })} />
          </div>
          <p class="muted small">{t('preview.readOnly')}</p>
          <div class="preview-code" ref={previewHost} dir="ltr" />
          <Button icon="copy" label={hasCopy ? t('mode.openCopy') : t('mode.createCopy')} onClick={() => void openPythonCopy()} />
          <p class="muted small">{hasCopy ? t('mode.openCopyExplain') : t('mode.createCopyExplain')}</p>
          {(errors.length > 0 || warnings.length > 0) && (
            <div class="problems" aria-live="polite">
              <h3>
                <Icon name={errors.length ? 'error' : 'warning'} size={18} /> {t('problems.title', { count: errors.length + warnings.length })}
              </h3>
              <ul>
                {[...errors, ...warnings].map((pr, i) => (
                  <li key={i} class={`problem problem-${pr.severity}`}>
                    <strong>{t(`problems.${pr.severity}`)}</strong>{' '}
                    <button type="button" class="link" onClick={() => pr.blockId && (reveal.value = { blockId: pr.blockId })}>
                      {problemText(pr)}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      ) : (
        <Button class="preview-toggle" icon="code" label={t('preview.show')} onClick={() => void saveSettings({ ...settings.value, previewOpen: true })} />
      )}
    </div>
  );
}

/** Context menu item: help for Detect and Do blocks. */
let menuRegistered = false;
export function registerBlockHelpMenu(): void {
  if (menuRegistered) return;
  menuRegistered = true;
  Blockly.ContextMenuRegistry.registry.register({
    id: 'pico_component_help',
    scopeType: Blockly.ContextMenuRegistry.ScopeType.BLOCK,
    weight: 100,
    displayText: () => t('blocks.helpMenu'),
    preconditionFn: (scope) => {
      const block = scope.block;
      if (!block) return 'hidden';
      return BY_SETUP_BLOCK.has(block.type) || block.getField('COMPONENT') ? 'enabled' : 'hidden';
    },
    callback: (scope) => {
      const block = scope.block!;
      const id = block.getFieldValue('COMPONENT');
      const variable = id ? block.workspace.getVariableMap().getVariableById(id) : null;
      const type = COMPONENT_TYPES.find((c) => c.varType === variable?.getType());
      if (!type) return;
      const setup = block.workspace.getTopBlocks(false).find((b) => b.type === type.setupBlock && b.getFieldValue('COMPONENT') === id);
      const pins: Record<string, number> = {};
      for (const role of type.pins) pins[role.field.toLowerCase()] = Number(setup?.getFieldValue(role.field));
      void openComponentHelp(type.id, variable!.getName(), pins);
    },
  });
}

