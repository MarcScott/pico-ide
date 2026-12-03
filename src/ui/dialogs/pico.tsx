/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Dialogs for projects saved on the Pico: Save to Pico (FILE 03), Open from
// Pico (FILE 04) and Run on power up (RUN 03). Each says what will happen to
// the files on the Pico before anything changes (FILE 02).

import { useState } from 'preact/hooks';
import { Button, Dialog, Icon, Notice } from '../kit';
import { showDialog } from '../../app/state';
import { t, formatDateTime } from '../../i18n';
import { formatBytes } from '../../transport/bytes';
import type { Project } from '../../project/model';
import {
  PICO_NAME_MAX,
  PICO_PROJECTS_DIR,
  STARTUP_PATH,
  defaultPicoName,
  picoStatusOf,
  planSave,
  type PicoEntry,
  type PicoProjectsScan,
  type SavePlan,
} from '../../project/pico';

/** True if /main.py runs this saved project. */
function runsOnPowerUp(scan: PicoProjectsScan, entry: PicoEntry): boolean {
  return scan.startup.kind === 'launcher' && scan.startup.launcher.folder === entry.path;
}

function savedProjects(scan: PicoProjectsScan): PicoEntry[] {
  return scan.entries.filter((e) => e.meta);
}

/** Mode and save time, such as "Blocks · saved 3 Dec 2026, 10:42". */
function describe(entry: PicoEntry): string {
  const meta = entry.meta!;
  const mode = t(`mode.${meta.mode}`);
  return meta.updatedAt ? t('picoProjects.describe', { mode, time: formatDateTime(meta.updatedAt) }) : mode;
}

// ---------------------------------------------------------------- save

export interface SaveChoice {
  plan: Extract<SavePlan, { kind: 'new' | 'update' | 'move' | 'replace' }>;
  /** Move a replaced project to a backup folder instead of deleting it. */
  backupProject: boolean;
  runOnPowerUp: boolean;
  /** Copy a main.py the IDE did not make before replacing it. */
  backupStartup: boolean;
}

export function askSaveToPico(opts: { project: Project; scan: PicoProjectsScan; size: number; free: number; runOnPowerUp: boolean }): Promise<SaveChoice | null> {
  return showDialog<SaveChoice | null>((close) => <SaveToPico {...opts} close={close} />);
}

function SaveToPico(props: { project: Project; scan: PicoProjectsScan; size: number; free: number; runOnPowerUp: boolean; close: (v: SaveChoice | null) => void }) {
  const { project: p, scan } = props;
  const status = picoStatusOf(p, scan);
  const [name, setName] = useState(() => defaultPicoName(p.id, p.name, scan.entries));
  const [backupProject, setBackupProject] = useState(true);
  const [backupStartup, setBackupStartup] = useState(true);
  const [powerUp, setPowerUp] = useState(props.runOnPowerUp || (status.kind !== 'not-saved' && status.kind !== 'unknown' && status.here && status.powerUp));
  const plan = planSave(name, p.id, scan.entries);
  const tooBig = plan.kind === 'new' && props.size > props.free;
  const ok = plan.kind !== 'invalid' && plan.kind !== 'not-ide' && !tooBig;
  const others = savedProjects(scan).filter((e) => e.meta!.id !== p.id);
  const replacesOwnStartup = powerUp && scan.startup.kind === 'other';
  const submit = (e: Event) => {
    e.preventDefault();
    if (ok) props.close({ plan: plan as SaveChoice['plan'], backupProject, runOnPowerUp: powerUp, backupStartup });
  };
  return (
    <Dialog title={t('picoSave.title')} onClose={() => props.close(null)}>
      <form class="form" onSubmit={submit}>
        <p>{t('picoSave.intro')}</p>
        <label class="field">
          <span>{t('picoSave.name')}</span>
          <input
            type="text"
            value={name}
            data-autofocus
            maxLength={PICO_NAME_MAX + 20}
            aria-invalid={plan.kind === 'invalid' || plan.kind === 'not-ide'}
            aria-describedby="pico-save-plan"
            onInput={(e) => setName((e.target as HTMLInputElement).value)}
            onFocus={(e) => (e.target as HTMLInputElement).select()}
          />
        </label>
        <p class="muted small">
          {t('picoSave.folder')}{' '}
          <code dir="ltr">{plan.kind === 'invalid' ? `${PICO_PROJECTS_DIR}/…` : `${plan.path}/`}</code>
        </p>
        <div id="pico-save-plan" aria-live="polite">
          <PlanNotice plan={plan} tooBig={tooBig} />
          {status.kind === 'pico-newer' && plan.kind === 'update' && <Notice kind="warning">{t('picoSave.picoNewer')}</Notice>}
        </div>
        {plan.kind === 'replace' && (
          <label class="check">
            <input type="checkbox" checked={backupProject} onChange={(e) => setBackupProject((e.target as HTMLInputElement).checked)} />
            <span>{t('picoSave.backup', { name: plan.existing.name })}</span>
          </label>
        )}
        <label class="check">
          <input type="checkbox" checked={powerUp} onChange={(e) => setPowerUp((e.target as HTMLInputElement).checked)} />
          <span>{t('picoSave.runOnPowerUp')}</span>
        </label>
        {replacesOwnStartup && (
          <>
            <Notice kind="warning">{t('powerUp.replaceOwn')}</Notice>
            <label class="check">
              <input type="checkbox" checked={backupStartup} onChange={(e) => setBackupStartup((e.target as HTMLInputElement).checked)} />
              <span>{t('powerUp.backup')}</span>
            </label>
          </>
        )}
        {others.length > 0 && <p class="muted small">{t('picoSave.alreadyThere', { names: others.map((e) => `“${e.name}”`).join(', ') })}</p>}
        <p class="muted small">{t('picoSave.size', { size: formatBytes(props.size), free: formatBytes(props.free) })}</p>
        <div class="dialog-actions">
          <Button label={t('common.cancel')} onClick={() => props.close(null)} />
          <Button
            type="submit"
            variant={plan.kind === 'replace' ? 'danger' : 'primary'}
            icon="save"
            label={plan.kind === 'replace' ? t('picoSave.replace') : t('picoSave.save')}
            disabled={!ok}
          />
        </div>
      </form>
    </Dialog>
  );
}

function PlanNotice({ plan, tooBig }: { plan: SavePlan; tooBig: boolean }) {
  if (plan.kind === 'invalid') {
    const message = plan.error === 'required' ? t('common.required') : plan.error === 'too-long' ? t('picoSave.name.tooLong', { max: PICO_NAME_MAX }) : t('picoSave.name.chars');
    return (
      <p class="field-error" role="alert">
        {message}
      </p>
    );
  }
  if (tooBig) return <Notice kind="error">{t('picoSave.tooBig')}</Notice>;
  switch (plan.kind) {
    case 'new':
      return <Notice kind="info">{t('picoSave.plan.new')}</Notice>;
    case 'update':
      return <Notice kind="info">{t('picoSave.plan.update')}</Notice>;
    case 'move':
      return <Notice kind="info">{t('picoSave.plan.move', { old: plan.mine.name })}</Notice>;
    case 'replace':
      return (
        <Notice kind="warning">
          {t('picoSave.plan.replace', { name: plan.existing.name, details: describe(plan.existing) })}
          {plan.mine && <> {t('picoSave.plan.replaceMove', { old: plan.mine.name })}</>}
        </Notice>
      );
    case 'not-ide':
      return <Notice kind="error">{t('picoSave.plan.notIde', { name: plan.existing.name })}</Notice>;
  }
}

// ---------------------------------------------------------------- run on power up

export type PowerUpChoice = { kind: 'project'; entry: PicoEntry } | { kind: 'save-this' } | { kind: 'none' };

export function askRunOnPowerUp(opts: { project: Project | null; scan: PicoProjectsScan }): Promise<{ choice: PowerUpChoice; backup: boolean } | null> {
  return showDialog<{ choice: PowerUpChoice; backup: boolean } | null>((close) => <RunOnPowerUp {...opts} close={close} />);
}

function RunOnPowerUp(props: { project: Project | null; scan: PicoProjectsScan; close: (v: { choice: PowerUpChoice; backup: boolean } | null) => void }) {
  const { project: p, scan } = props;
  const saved = savedProjects(scan);
  const status = p ? picoStatusOf(p, scan) : null;
  // The open project is offered first when it is not on this Pico, or has changed since it was saved.
  const offerSave = !!p && !!status && (status.kind === 'not-saved' || status.kind === 'changed' || status.kind === 'pico-newer');
  const current = saved.find((e) => runsOnPowerUp(scan, e));
  const mine = p ? saved.find((e) => e.meta!.id === p.id) : undefined;
  const initial = offerSave ? 'save-this' : (mine?.path ?? current?.path ?? saved[0]?.path ?? 'none');
  const [value, setValue] = useState<string>(initial);
  const [backup, setBackup] = useState(true);
  const choice: PowerUpChoice =
    value === 'save-this' ? { kind: 'save-this' } : value === 'none' ? { kind: 'none' } : { kind: 'project', entry: saved.find((e) => e.path === value)! };
  const touchesOwn = scan.startup.kind === 'other' && choice.kind !== 'save-this';
  const unchanged = (choice.kind === 'project' && current === choice.entry) || (choice.kind === 'none' && scan.startup.kind === 'none');
  const currentText =
    scan.startup.kind === 'none'
      ? t('powerUp.current.none')
      : scan.startup.kind === 'other'
        ? t('powerUp.current.other')
        : current
          ? t('powerUp.current.project', { name: current.name })
          : t('powerUp.current.missing', { folder: scan.startup.launcher.folder });
  return (
    <Dialog
      title={t('powerUp.title')}
      onClose={() => props.close(null)}
      actions={
        <>
          <Button label={t('common.cancel')} onClick={() => props.close(null)} />
          <Button
            variant="primary"
            icon="power"
            label={choice.kind === 'save-this' ? t('powerUp.saveFirst') : t('powerUp.confirm')}
            disabled={unchanged}
            onClick={() => props.close({ choice, backup })}
          />
        </>
      }
    >
      <p>{t('powerUp.intro')}</p>
      <p>
        <strong>{currentText}</strong>
      </p>
      <fieldset class="choices">
        <legend>{t('powerUp.choose')}</legend>
        {offerSave && p && (
          <label class="choice">
            <input type="radio" name="power-up" checked={value === 'save-this'} onChange={() => setValue('save-this')} />
            <span>
              <strong>{p.name}</strong>
              <span class="small muted">{t(status!.kind === 'not-saved' ? 'powerUp.saveThis' : 'powerUp.saveThisAgain')}</span>
            </span>
          </label>
        )}
        {saved.map((e) => (
          <label key={e.path} class="choice">
            <input type="radio" name="power-up" checked={value === e.path} onChange={() => setValue(e.path)} />
            <span>
              <strong dir="auto">{e.name}</strong>
              <span class="small muted">
                {describe(e)}
                {mine === e && ` · ${t(offerSave ? 'powerUp.thisProjectSaved' : 'powerUp.thisProject')}`}
                {runsOnPowerUp(scan, e) && ` · ${t('powerUp.runsNow')}`}
              </span>
            </span>
          </label>
        ))}
        <label class="choice">
          <input type="radio" name="power-up" checked={value === 'none'} onChange={() => setValue('none')} />
          <span>
            <strong>{t('powerUp.none')}</strong>
          </span>
        </label>
      </fieldset>
      {touchesOwn && (
        <>
          <Notice kind="warning">{t(choice.kind === 'none' ? 'powerUp.removeOwn' : 'powerUp.replaceOwn')}</Notice>
          <label class="check">
            <input type="checkbox" checked={backup} onChange={(e) => setBackup((e.target as HTMLInputElement).checked)} />
            <span>{t('powerUp.backup')}</span>
          </label>
        </>
      )}
      <p class="muted small">{t('powerUp.how', { file: STARTUP_PATH })}</p>
    </Dialog>
  );
}

// ---------------------------------------------------------------- open

export function askOpenFromPico(scan: PicoProjectsScan): Promise<PicoEntry | null> {
  return showDialog<PicoEntry | null>((close) => <OpenFromPico scan={scan} close={close} />);
}

function OpenFromPico({ scan, close }: { scan: PicoProjectsScan; close: (v: PicoEntry | null) => void }) {
  const saved = savedProjects(scan);
  const [value, setValue] = useState(saved[0]?.path ?? '');
  const chosen = saved.find((e) => e.path === value) ?? null;
  return (
    <Dialog
      title={t('picoOpen.title')}
      onClose={() => close(null)}
      actions={
        <>
          <Button label={t('common.cancel')} onClick={() => close(null)} />
          <Button variant="primary" icon="download" label={t('picoOpen.open')} disabled={!chosen} onClick={() => close(chosen)} />
        </>
      }
    >
      <p>{t('picoOpen.intro')}</p>
      {saved.length === 0 ? (
        <Notice kind="info">{t('picoOpen.none')}</Notice>
      ) : (
        <fieldset class="choices">
          <legend>{t('picoOpen.choose')}</legend>
          {saved.map((e) => (
            <label key={e.path} class="choice">
              <input type="radio" name="pico-project" checked={value === e.path} onChange={() => setValue(e.path)} />
              <Icon name={e.meta!.mode === 'blocks' ? 'blocks' : 'code'} size={20} />
              <span>
                <strong dir="auto">{e.name}</strong>
                <span class="small muted">
                  {describe(e)}
                  {runsOnPowerUp(scan, e) && ` · ${t('powerUp.runsNow')}`}
                </span>
              </span>
            </label>
          ))}
        </fieldset>
      )}
    </Dialog>
  );
}
