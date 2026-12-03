/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Files on the Pico (FILE 01, FILE 02, PKG 08): list, view, upload,
// download, rename, delete and create folders. Overwrites and deletions are
// confirmed with their consequences; every write is verified. Projects saved
// on the Pico and the main.py that runs one on power up are labelled, and
// main.py follows its project when that folder is renamed or deleted (FILE 03, RUN 03).

import { useEffect, useRef, useState } from 'preact/hooks';
import { canUseBoard, connection, consoleModel, picoProjects, project, settings } from '../../app/state';
import { t } from '../../i18n';
import { Button, Dialog, Icon, Notice, chooseFiles, downloadBytes } from '../kit';
import { Menu } from '../Menu';
import { confirm, prompt, alertDialog } from '../dialogs/basic';
import { showDialog } from '../../app/state';
import { connect, reportBoardError } from '../../app/board';
import { joinPath, dirname, basename, isValidBoardPath, type BoardEntry } from '../../board/fs';
import { formatBytes, decodeUtf8 } from '../../transport/bytes';
import { RUN_DIR } from '../../transport/connection';
import { addFile } from '../../app/projects';
import { isAllowedProjectFile } from '../../project/model';
import { checkMpy } from '../../packages/mpy';
import { saveSettings } from '../../app/settings';
import { openFromPico, refreshPicoProjects } from '../../app/pico';
import { PICO_PROJECTS_DIR, STARTUP_PATH, makeLauncher } from '../../project/pico';
import { utf8 } from '../../transport/bytes';

/** True for paths whose changes affect saved projects or what runs on power up. */
const affectsProjects = (path: string) => path === STARTUP_PATH || path === PICO_PROJECTS_DIR || path.startsWith(PICO_PROJECTS_DIR + '/');
/** True if `path` is `folder` or inside it. */
const within = (path: string, folder: string) => path === folder || path.startsWith(folder + '/');

export function PicoFilesPanel() {
  const [dir, setDir] = useState('/');
  const [entries, setEntries] = useState<BoardEntry[] | null>(null);
  const [space, setSpace] = useState<{ total: number; free: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ready = canUseBoard.value;
  const state = connection.state.value;
  const showHidden = settings.value.showHiddenFiles;
  const scan = picoProjects.value?.boardId === connection.board.value?.uniqueId ? picoProjects.value : null;
  const launcher = scan?.startup.kind === 'launcher' ? scan.startup.launcher : null;
  const savedProject = (e: BoardEntry) => (e.isDir && dirname(e.path) === PICO_PROJECTS_DIR ? (scan?.entries.find((x) => x.path === e.path && x.meta) ?? null) : null);
  const afterChange = async (...paths: string[]) => {
    if (paths.some(affectsProjects)) await refreshPicoProjects().catch(() => undefined);
  };

  const refresh = async (path = dir) => {
    if (connection.state.value !== 'ready') return;
    try {
      const [list, s] = await connection.exclusive('op.files.list', async (ctx) => [await ctx.fs.list(path), await ctx.fs.space()] as const);
      setEntries(list);
      setSpace(s);
      setDir(path);
      setError(null);
    } catch (err) {
      setError((err as Error).message);
      if (path !== '/') void refresh('/');
    }
  };

  // List files when the Pico connects and after a program ends (it may have
  // written files). Not on every return to "ready": listing is itself an
  // operation, so that would repeat forever.
  const connected = connection.isConnected.value;
  const previous = useRef(state);
  useEffect(() => {
    if (connected) void refresh(dir);
    else setEntries(null);
  }, [connected]);
  useEffect(() => {
    if (previous.current === 'running' && state === 'ready') void refresh(dir);
    previous.current = state;
  }, [state]);

  if (state === 'disconnected' || state === 'error' || state === 'connecting') {
    return (
      <div class="panel">
        <p>{t('picoFiles.connectFirst')}</p>
        <Button variant="primary" icon="plug" label={t('conn.connect')} disabled={state === 'connecting'} onClick={() => void connect()} />
        <p class="muted small">{t('picoFiles.separate')}</p>
      </div>
    );
  }

  const visible = (entries ?? []).filter((e) => showHidden || !e.name.startsWith('.'));
  const crumbs = dir === '/' ? ['/'] : ['/', ...dir.split('/').filter(Boolean)];

  const upload = async () => {
    const files = await chooseFiles('', true);
    if (!files.length) return;
    const done: string[] = [];
    const failed: string[] = [];
    for (const file of files) {
      const path = joinPath(dir, file.name);
      if (!isValidBoardPath(path) || file.size > 1024 * 1024) {
        failed.push(file.name);
        continue;
      }
      const data = new Uint8Array(await file.arrayBuffer());
      if (/\.mpy$/i.test(file.name)) {
        const board = connection.board.value;
        const verdict = board ? checkMpy(data, board.mpy) : { ok: true as const };
        if (!verdict.ok) {
          await alertDialog({ title: t('picoFiles.mpyTitle'), message: t(`picoFiles.mpy.${verdict.reason}`, { name: file.name }), kind: 'error' });
          failed.push(file.name);
          continue;
        }
      }
      try {
        const exists = await connection.exclusive('op.files.check', (ctx) => ctx.fs.stat(path));
        if (exists) {
          if (exists.isDir) {
            failed.push(file.name);
            continue;
          }
          const ok = await confirm({
            title: t('picoFiles.overwriteTitle'),
            message: t(path === '/main.py' ? 'picoFiles.overwriteMain' : 'picoFiles.overwriteMessage', { name: path }),
            confirmLabel: t('picoFiles.overwrite'),
            danger: true,
          });
          if (!ok) continue;
        }
        await connection.exclusive('op.files.uploading', (ctx) => ctx.fs.write(path, data, (p) => ctx.progress(p)), { name: file.name });
        done.push(file.name);
      } catch (err) {
        failed.push(file.name);
        reportBoardError(err, 'upload');
        if (connection.state.value !== 'ready') break;
      }
    }
    if (done.length) consoleModel.notice(t('picoFiles.uploaded', { files: done.join(', ') }), 'success');
    if (failed.length) consoleModel.notice(t('picoFiles.uploadFailed', { files: failed.join(', ') }), 'error');
    await refresh();
    await afterChange(...done.map((name) => joinPath(dir, name)));
  };

  const openEntry = async (e: BoardEntry) => {
    if (e.isDir) return void refresh(e.path);
    try {
      const data = await connection.exclusive('op.files.reading', (ctx) => ctx.fs.read(e.path, (p) => ctx.progress(p)), { name: e.name });
      await showFile(e, data);
    } catch (err) {
      reportBoardError(err, 'read');
    }
  };

  const download = async (e: BoardEntry) => {
    try {
      const data = await connection.exclusive('op.files.reading', (ctx) => ctx.fs.read(e.path, (p) => ctx.progress(p)), { name: e.name });
      downloadBytes(e.name, data);
    } catch (err) {
      reportBoardError(err, 'read');
    }
  };

  const rename = async (e: BoardEntry) => {
    const name = await prompt({
      title: t('picoFiles.rename'),
      label: t('files.name'),
      value: e.name,
      validate: (v) => (!v.trim() ? t('common.required') : /[/\\]/.test(v) || !isValidBoardPath(joinPath(dir, v)) ? t('files.invalidName') : null),
    });
    if (!name || name === e.name) return;
    const target = joinPath(dirname(e.path), name);
    try {
      const exists = await connection.exclusive('op.files.check', (ctx) => ctx.fs.stat(target));
      if (exists) {
        await alertDialog({ title: t('picoFiles.rename'), message: t('files.exists', { name }), kind: 'error' });
        return;
      }
      // A project that runs on power up keeps running after its folder is renamed.
      const follow = launcher && within(launcher.folder, e.path) ? { ...launcher, folder: target + launcher.folder.slice(e.path.length) } : null;
      await connection.exclusive('op.files.renaming', async (ctx) => {
        await ctx.fs.rename(e.path, target);
        if (follow && affectsProjects(follow.folder)) await ctx.fs.write(STARTUP_PATH, utf8(makeLauncher(follow)));
      });
      await refresh();
      await afterChange(e.path, target);
    } catch (err) {
      reportBoardError(err, 'rename');
    }
  };

  const remove = async (e: BoardEntry) => {
    const special = e.path === '/lib' || e.path === '/main.py' || e.path === '/boot.py' || e.path.startsWith('/.pico-ide');
    const saved = savedProject(e);
    // Deleting the project that runs on power up deletes the main.py that runs it too.
    const stopsPowerUp = !!launcher && e.isDir && within(launcher.folder, e.path);
    const ok = await confirm({
      title: e.isDir ? t('picoFiles.deleteFolderTitle') : t('picoFiles.deleteTitle'),
      message: (
        <>
          <p>{t(e.isDir ? 'picoFiles.deleteFolderMessage' : 'picoFiles.deleteMessage', { name: e.path })}</p>
          {special && <Notice kind="warning">{t(`picoFiles.deleteSpecial.${e.path === '/lib' ? 'lib' : e.path === '/main.py' ? 'main' : e.path === '/boot.py' ? 'boot' : 'ide'}`)}</Notice>}
          {saved && <Notice kind="info">{t('picoFiles.deleteSpecial.project')}</Notice>}
          {stopsPowerUp && <Notice kind="warning">{t('picoFiles.deleteSpecial.powerUp')}</Notice>}
        </>
      ),
      confirmLabel: t('picoFiles.delete'),
      danger: true,
    });
    if (!ok) return;
    try {
      await connection.exclusive(
        'op.files.deleting',
        async (ctx) => {
          if (e.isDir) await ctx.fs.removeTree(e.path);
          else await ctx.fs.remove(e.path);
          if (stopsPowerUp) await ctx.fs.removeIfExists(STARTUP_PATH);
        },
        { name: e.name },
      );
      consoleModel.notice(t('picoFiles.deleted', { name: e.path }), 'info');
      if (stopsPowerUp) consoleModel.notice(t('powerUp.cleared'), 'info');
      await refresh();
      await afterChange(e.path);
    } catch (err) {
      reportBoardError(err, 'delete');
    }
  };

  const newFile = async () => {
    const name = await prompt({
      title: t('picoFiles.newFile'),
      label: t('files.name'),
      value: 'notes.txt',
      validate: (v) => (!v.trim() ? t('common.required') : /[/\\]/.test(v) || !isValidBoardPath(joinPath(dir, v)) ? t('files.invalidName') : null),
    });
    if (!name) return;
    const path = joinPath(dir, name);
    try {
      const exists = await connection.exclusive('op.files.check', (ctx) => ctx.fs.stat(path));
      if (exists) {
        await alertDialog({ title: t('picoFiles.newFile'), message: t('files.exists', { name }), kind: 'error' });
        return;
      }
      await connection.exclusive('op.files.creating', (ctx) => ctx.fs.write(path, new Uint8Array(0)));
      await refresh();
      await afterChange(path);
    } catch (err) {
      reportBoardError(err, 'create');
    }
  };

  const newFolder = async () => {
    const name = await prompt({
      title: t('picoFiles.newFolder'),
      label: t('picoFiles.folderName'),
      validate: (v) => (!v.trim() ? t('common.required') : /[/\\]/.test(v) || !isValidBoardPath(joinPath(dir, v)) ? t('files.invalidName') : null),
    });
    if (!name) return;
    try {
      await connection.exclusive('op.files.creating', (ctx) => ctx.fs.mkdir(joinPath(dir, name)));
      await refresh();
      await afterChange(joinPath(dir, name));
    } catch (err) {
      reportBoardError(err, 'mkdir');
    }
  };

  return (
    <div class="panel">
      <Notice kind="info" title={t('picoFiles.title')}>
        {t('picoFiles.separate')}
      </Notice>
      <div class="panel-actions">
        <Button icon="refresh" label={t('picoFiles.refresh')} disabled={!ready} onClick={() => void refresh()} />
        <Button icon="upload" label={t('picoFiles.upload')} disabled={!ready} onClick={() => void upload()} />
        <Button icon="file" label={t('picoFiles.newFile')} disabled={!ready} onClick={() => void newFile()} />
        <Button icon="folder" label={t('picoFiles.newFolder')} disabled={!ready} onClick={() => void newFolder()} />
      </div>
      {!ready && <p class="muted small">{t('picoFiles.busy')}</p>}
      <nav class="breadcrumbs" aria-label={t('picoFiles.location')} dir="ltr">
        {crumbs.map((c, i) => {
          const path = i === 0 ? '/' : '/' + crumbs.slice(1, i + 1).join('/');
          return (
            <button key={path} type="button" class="link" disabled={!ready} aria-current={path === dir ? 'location' : undefined} onClick={() => void refresh(path)}>
              {i === 0 ? t('picoFiles.root') : c}
            </button>
          );
        })}
      </nav>
      {error && <Notice kind="error">{error}</Notice>}
      <ul class="file-tree" aria-label={t('picoFiles.title')}>
        {dir !== '/' && (
          <li>
            <button type="button" class="file-button" disabled={!ready} onClick={() => void refresh(dirname(dir))}>
              <Icon name="folder" size={16} />
              <span>{t('picoFiles.up')}</span>
            </button>
          </li>
        )}
        {visible.map((e) => (
          <li key={e.path}>
            <button type="button" class="file-button" disabled={!ready} onClick={() => void openEntry(e)}>
              <Icon name={e.isDir ? 'folder' : 'file'} size={16} />
              <span dir="ltr">{e.name}</span>
              {!e.isDir && <span class="muted small">{formatBytes(e.size)}</span>}
              {e.path === RUN_DIR.split('/').slice(0, 2).join('/') && <span class="badge badge-neutral">{t('picoFiles.ideFolder')}</span>}
              {e.path === PICO_PROJECTS_DIR && <span class="badge badge-neutral">{t('picoFiles.projectsFolder')}</span>}
              {savedProject(e) && <span class="badge badge-info">{t(`mode.${savedProject(e)!.meta!.mode}`)}</span>}
              {launcher && e.isDir && e.path === launcher.folder && <span class="badge badge-ok">{t('picoFiles.runsOnPowerUp')}</span>}
              {launcher && e.path === STARTUP_PATH && <span class="badge badge-ok">{t('picoFiles.startsProject', { name: basename(launcher.folder) })}</span>}
            </button>
            <Menu
              label={t('files.actionsFor', { name: e.name })}
              icon="menu"
              buttonClass="btn-quiet icon-only small"
              items={[
                ...(savedProject(e) ? [{ label: t('picoFiles.openProject'), icon: 'folder', onSelect: () => void openFromPico(savedProject(e)!), disabled: !ready }] : []),
                ...(e.isDir ? [] : [{ label: t('picoFiles.view'), icon: 'file', onSelect: () => void openEntry(e), disabled: !ready }]),
                ...(e.isDir ? [] : [{ label: t('picoFiles.download'), icon: 'download', onSelect: () => void download(e), disabled: !ready }]),
                { label: t('picoFiles.rename'), icon: 'edit', onSelect: () => void rename(e), disabled: !ready },
                { label: t('picoFiles.delete'), icon: 'trash', onSelect: () => void remove(e), disabled: !ready },
              ]}
            />
          </li>
        ))}
        {entries && visible.length === 0 && <li class="muted">{t('picoFiles.empty')}</li>}
      </ul>
      <label class="check small">
        <input type="checkbox" checked={showHidden} onChange={(e) => void saveSettings({ ...settings.value, showHiddenFiles: (e.target as HTMLInputElement).checked })} />
        <span>{t('picoFiles.showHidden')}</span>
      </label>
      {space && <p class="muted small">{t('picoFiles.space', { free: formatBytes(space.free), total: formatBytes(space.total) })}</p>}
    </div>
  );
}

function showFile(entry: BoardEntry, data: Uint8Array): Promise<void> {
  let text: string | null = null;
  try {
    text = data.length <= 256 * 1024 ? new TextDecoder('utf-8', { fatal: true }).decode(data) : null;
  } catch {
    text = null;
  }
  const p = project.value;
  const canCopy = p?.mode === 'python' && text !== null && isAllowedProjectFile(entry.name);
  return showDialog<void>((close) => (
    <Dialog
      title={entry.path}
      wide
      onClose={() => close()}
      actions={
        <>
          <Button icon="download" label={t('picoFiles.download')} onClick={() => downloadBytes(entry.name, data)} />
          {canCopy && (
            <Button
              icon="copy"
              label={t('picoFiles.copyToProject')}
              onClick={async () => {
                const exists = p!.files.some((f) => f.path === basename(entry.path));
                const name = exists ? `pico_${basename(entry.path)}` : basename(entry.path);
                addFile(name, text!);
                consoleModel.notice(t('picoFiles.copied', { name }), 'success');
                close();
              }}
            />
          )}
          <Button variant="primary" label={t('common.close')} onClick={() => close()} />
        </>
      }
    >
      {text === null ? (
        <p>{t('picoFiles.binary', { size: formatBytes(data.length) })}</p>
      ) : (
        <pre class="code-block file-view" dir="ltr">
          {decodeUtf8(data)}
        </pre>
      )}
    </Dialog>
  ));
}
