/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Installing and recovering MicroPython (D 09). The IDE installs the bundled
// firmware itself over WebUSB; the steps for copying the UF2 by hand stay
// available for computers where that is blocked.

import { useEffect, useState } from 'preact/hooks';
import { Button, Dialog, Notice, ProgressBar } from '../kit';
import { showDialog, project, boardProfile, connection, consoleModel } from '../../app/state';
import { connect } from '../../app/board';
import {
  boardForChip,
  chooseBootrom,
  driveSaveAvailable,
  findBootrom,
  firmwareFile,
  installFirmware,
  loadFirmwareInfo,
  reconnectAfterInstall,
  restartIntoBootloader,
  saveToDrive,
  webUsbAvailable,
  type FirmwareInfo,
} from '../../app/firmware';
import { FlashError, chipOf, type FlashErrorCode, type FlashProgress } from '../../firmware/picoboot';
import { t } from '../../i18n';
import { PROFILES, type BoardProfileId } from '../../board/profiles';
import { PicoDiagram } from '../PicoDiagram';
import { formatBytes } from '../../transport/bytes';
import { isTransportError } from '../../transport/errors';

type Stage =
  | { kind: 'choose' }
  | { kind: 'restarting' }
  | { kind: 'pick' }
  | { kind: 'installing'; progress: FlashProgress }
  | { kind: 'reconnecting' }
  | { kind: 'done'; connected: boolean }
  | { kind: 'drive' }
  | { kind: 'error'; code: ErrorCode; detail: string };

type ErrorCode = FlashErrorCode | 'program-wont-stop';

export function openFirmwareGuide(): Promise<void> {
  return showDialog<void>((close) => <FirmwareDialog close={close} />);
}

function FirmwareDialog({ close }: { close: () => void }) {
  const [board, setBoard] = useState<BoardProfileId>(boardProfile.value?.id ?? project.value?.board ?? 'pico');
  const [info, setInfo] = useState<FirmwareInfo | null>(null);
  const [failed, setFailed] = useState(false);
  const [stage, setStage] = useState<Stage>({ kind: 'choose' });
  const [switched, setSwitched] = useState<BoardProfileId | null>(null);
  useEffect(() => {
    loadFirmwareInfo()
      .then(setInfo)
      .catch(() => setFailed(true));
  }, []);
  const fw = info?.boards[board];
  const name = t(PROFILES[board].nameKey);
  const version = info?.micropython ?? '';
  const connected = connection.isConnected.value;
  const busy = ['restarting', 'installing', 'reconnecting'].includes(stage.kind);
  const canInstall = webUsbAvailable() && !!fw?.asset;
  const canSaveToDrive = driveSaveAvailable() && !!fw?.asset;

  // Without an extra driver, Windows cannot open an original Pico or Pico W in
  // install mode. Say that rather than blame another program.
  const needsDriver = (code: ErrorCode) => code === 'cannot-open' && /Windows/.test(navigator.userAgent) && PROFILES[board].chip === 'RP2040';
  const errorText = (code: ErrorCode) => t(needsDriver(code) ? 'firmware.err.windowsDriver' : `firmware.err.${code}`);
  // Trying again cannot work without the driver, so offer the drive first.
  const driveFirst = stage.kind === 'error' && needsDriver(stage.code) && canSaveToDrive;

  const fail = (err: unknown) => {
    const code = err instanceof FlashError ? err.code : isTransportError(err, 'program-wont-stop') ? 'program-wont-stop' : 'failed';
    const detail = String((err as Error)?.message ?? err);
    consoleModel.notice(t('firmware.console.failed', { reason: errorText(code) }), 'error');
    setStage({ kind: 'error', code, detail });
  };

  const install = async (device: USBDevice) => {
    const chip = chipOf(device)!;
    const target = boardForChip(board, chip);
    if (target !== board) {
      setBoard(target);
      setSwitched(target);
    }
    const data = await firmwareFile(info!, target);
    setStage({ kind: 'installing', progress: { phase: 'preparing', done: 0, total: 1 } });
    await installFirmware(device, data, chip, (progress) => setStage({ kind: 'installing', progress }));
    consoleModel.notice(t('firmware.console.installed', { version, board: t(PROFILES[target].nameKey) }), 'success');
    setStage({ kind: 'reconnecting' });
    setStage({ kind: 'done', connected: await reconnectAfterInstall() });
  };

  /** Install button: restart a connected Pico into the boot ROM, or find one in BOOTSEL mode. */
  const start = async () => {
    try {
      if (connected) {
        setStage({ kind: 'restarting' });
        await restartIntoBootloader();
        const device = await findBootrom(8000);
        // The first time, the browser has to ask which device to use.
        if (device) await install(device);
        else setStage({ kind: 'pick' });
      } else {
        await install((await findBootrom()) ?? (await chooseBootrom()));
      }
    } catch (err) {
      if (err instanceof FlashError && err.code === 'no-device') setStage((s) => (s.kind === 'pick' ? s : { kind: 'choose' }));
      else fail(err);
    }
  };

  const pick = async () => {
    try {
      await install(await chooseBootrom());
    } catch (err) {
      if (err instanceof FlashError && err.code === 'no-device') return;
      fail(err);
    }
  };

  const saveDrive = async () => {
    try {
      const data = await firmwareFile(info!, board);
      if ((await saveToDrive(fw!.file, data)) === 'cancelled') return;
      consoleModel.notice(t('firmware.console.saved', { drive: fw!.drive }), 'info');
      setStage({ kind: 'reconnecting' });
      setStage({ kind: 'done', connected: await reconnectAfterInstall(15_000) });
    } catch (err) {
      fail(err);
    }
  };

  const actions = busy ? null : stage.kind === 'done' ? (
    <>
      {!stage.connected && <Button icon="plug" label={t('firmware.connect')} onClick={() => void connect().then((ok) => ok && close())} />}
      <Button variant="primary" label={t('common.done')} onClick={() => close()} />
    </>
  ) : (
    <>
      <Button label={t('common.close')} onClick={() => close()} />
      {stage.kind === 'choose' && canInstall && (
        <Button variant="primary" icon="chip" label={t('firmware.install', { version, board: name })} onClick={() => void start()} />
      )}
    </>
  );

  return (
    <Dialog title={t('firmware.title')} onClose={() => !busy && close()} wide actions={actions}>
      {stage.kind === 'choose' && (
        <>
          <p>{t('firmware.intro')}</p>
          <BoardChoice board={board} onChange={setBoard} />
          {failed && <Notice kind="warning">{t('firmware.infoMissing')}</Notice>}
          {canInstall ? (
            <>
              {connected ? (
                <p>{t('firmware.auto.connected', { version })}</p>
              ) : (
                <>
                  <p>{t('firmware.step.bootsel')}</p>
                  <div class="bootsel-diagram">
                    <PicoDiagram bootsel board={board} title={t('firmware.diagram')} />
                  </div>
                  <p>{t('firmware.auto.choose')}</p>
                </>
              )}
              <p class="muted">{t('firmware.auto.keeps')}</p>
            </>
          ) : (
            info && <Notice kind="info">{t('firmware.auto.unavailable')}</Notice>
          )}
          <ManualSteps info={info} board={board} open={!canInstall && !!info} />
        </>
      )}

      {stage.kind === 'restarting' && <p role="status">{t('firmware.restarting')}</p>}

      {stage.kind === 'pick' && (
        <>
          <p>{t('firmware.pick')}</p>
          <Button variant="primary" icon="chip" label={t('firmware.choosePico')} onClick={() => void pick()} />
        </>
      )}

      {stage.kind === 'installing' && (
        <>
          {switched && <Notice kind="info">{t('firmware.switched', { board: t(PROFILES[switched].nameKey) })}</Notice>}
          <p role="status">{t(`firmware.phase.${stage.progress.phase}`)}</p>
          <ProgressBar value={progressValue(stage.progress)} max={100} label={t('firmware.progress')} />
          <Notice kind="warning">{t('firmware.dontUnplug')}</Notice>
        </>
      )}

      {stage.kind === 'reconnecting' && <p role="status">{t('firmware.reconnecting')}</p>}

      {stage.kind === 'done' && (
        <Notice kind="success">{stage.connected ? t('firmware.done.connected', { version }) : t('firmware.done.connect', { version })}</Notice>
      )}

      {stage.kind === 'drive' && (
        <>
          <ol class="steps steps-large">
            <li>
              <p>{t('firmware.step.bootsel')}</p>
              <div class="bootsel-diagram">
                <PicoDiagram bootsel board={board} title={t('firmware.diagram')} />
              </div>
            </li>
            <li>
              <p>{t('firmware.drive.choose', { drive: fw?.drive ?? 'RPI-RP2' })}</p>
              <Button variant="primary" icon="download" label={t('firmware.drive.save', { drive: fw?.drive ?? 'RPI-RP2' })} onClick={() => void saveDrive()} />
            </li>
          </ol>
          <ManualSteps info={info} board={board} />
        </>
      )}

      {stage.kind === 'error' && (
        <>
          <Notice kind="error">{errorText(stage.code)}</Notice>
          <details>
            <summary>{t('firmware.err.details')}</summary>
            <pre dir="ltr" class="small">{stage.detail}</pre>
          </details>
          <div class="card-actions">
            {driveFirst && <Button variant="primary" icon="download" label={t('firmware.drive.instead')} onClick={() => setStage({ kind: 'drive' })} />}
            <Button variant={driveFirst ? 'plain' : 'primary'} icon="restart" label={t('firmware.tryAgain')} onClick={() => setStage({ kind: 'choose' })} />
            {canSaveToDrive && !driveFirst && <Button icon="download" label={t('firmware.drive.instead')} onClick={() => setStage({ kind: 'drive' })} />}
          </div>
          <ManualSteps info={info} board={board} />
        </>
      )}

      {!busy && stage.kind !== 'done' && <Recovery />}
    </Dialog>
  );
}

function progressValue(p: FlashProgress): number {
  // Writing takes most of the time; checking reads it all back.
  const part = p.total ? p.done / p.total : 0;
  if (p.phase === 'preparing') return 0;
  if (p.phase === 'writing') return Math.round(part * 80);
  if (p.phase === 'checking') return 80 + Math.round(part * 18);
  return 100;
}

function BoardChoice({ board, onChange }: { board: BoardProfileId; onChange: (b: BoardProfileId) => void }) {
  return (
    <>
      <fieldset class="choices">
        <legend>{t('firmware.step.board')}</legend>
        {Object.values(PROFILES).map((p) => (
          <label key={p.id} class="choice">
            <input type="radio" name="fw-board" checked={board === p.id} onChange={() => onChange(p.id)} />
            <span>{t(p.nameKey)}</span>
          </label>
        ))}
      </fieldset>
      <p class="muted">{t('firmware.step.boardHint')}</p>
    </>
  );
}

/** Copying the UF2 by hand, for when the browser cannot reach the Pico. */
function ManualSteps({ info, board, open = false }: { info: FirmwareInfo | null; board: BoardProfileId; open?: boolean }) {
  const fw = info?.boards[board];
  return (
    <details open={open}>
      <summary>{t('firmware.manual.title')}</summary>
      <ol class="steps">
        <li>
          <p>{t('firmware.step.download')}</p>
          {fw &&
            (fw.bundled && fw.asset ? (
              <a class="btn btn-plain" href={fw.asset} download={fw.file}>
                {t('firmware.save', { board: t(PROFILES[board].nameKey), version: info!.micropython, size: formatBytes(fw.size ?? 0) })}
              </a>
            ) : (
              <>
                <a class="btn btn-plain" href={fw.url} target="_blank" rel="noopener noreferrer">
                  {t('firmware.saveOnline', { board: t(PROFILES[board].nameKey), version: info!.micropython })}
                </a>
                <p class="muted">{t('firmware.onlineOnly')}</p>
              </>
            ))}
          {fw && (
            <p class="muted" dir="auto">
              {t('firmware.fileName')} <code dir="ltr">{fw.file}</code>
            </p>
          )}
        </li>
        <li>
          <p>{t('firmware.step.bootsel')}</p>
        </li>
        <li>
          <p>{t('firmware.step.drive', { drive: fw?.drive ?? 'RPI-RP2' })}</p>
        </li>
        <li>
          <p>{t('firmware.step.copy')}</p>
        </li>
        <li>
          <p>{t('firmware.step.connect')}</p>
        </li>
      </ol>
      <p class="muted">{t('firmware.managed')}</p>
    </details>
  );
}

function Recovery() {
  return (
    <details>
      <summary>{t('firmware.recovery.title')}</summary>
      <p>{t('firmware.recovery.text')}</p>
      <Notice kind="warning">{t('firmware.recovery.warning')}</Notice>
      <p>
        <a href="https://www.raspberrypi.com/documentation/microcontrollers/pico-series.html#resetting-flash-memory" target="_blank" rel="noopener noreferrer">
          {t('firmware.recovery.link')}
        </a>
      </p>
    </details>
  );
}
