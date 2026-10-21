/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Pinout guide, open from the toolbar at any time (DEV 03). Shows the board
// for the open project with the pins its components already use, a key to
// the label colours and every pin as a table.

import { Button, Dialog } from '../kit';
import { showDialog, project } from '../../app/state';
import { t } from '../../i18n';
import { activeWorkspace } from '../../blocks/active';
import { getProfile, HEADER } from '../../board/profiles';
import { PicoDiagram } from '../PicoDiagram';
import { componentPinMarks } from './components';

export function openPinout(): Promise<void> {
  return showDialog<void>((close) => <Pinout close={close} />);
}

function Pinout({ close }: { close: () => void }) {
  const profile = getProfile(project.value?.board);
  const ws = project.value?.mode === 'blocks' ? activeWorkspace.value : null;
  const marks = ws ? componentPinMarks(ws, 'selected') : [];
  const key = [
    { kind: 'gp', text: t('pinout.key.gp') },
    { kind: 'ground', text: t('pinout.key.ground') },
    { kind: 'power', text: t('pinout.key.power') },
    { kind: 'system', text: t('pinout.key.system') },
    ...(marks.length ? [{ kind: 'yours', text: t('pinout.key.yours') }] : []),
  ];
  return (
    <Dialog
      title={t('pinout.title', { board: t(profile.nameKey) })}
      wide
      onClose={() => close()}
      actions={<Button variant="primary" label={t('common.close')} onClick={() => close()} />}
    >
      <div class="pinout">
        <PicoDiagram marks={marks} board={profile.id} title={t('pinout.title', { board: t(profile.nameKey) })} />
        <div class="pinout-notes">
          <p>{t('pinout.intro')}</p>
          <h3>{t('pinout.keyTitle')}</h3>
          <ul class="pinout-key">
            {key.map((k) => (
              <li key={k.kind}>
                <span class={`pinout-swatch pinout-swatch-${k.kind}`} aria-hidden="true" />
                {k.text}
              </li>
            ))}
          </ul>
          <p>{t('component.adcOnly')}</p>
          <details class="pinout-list">
            <summary>{t('pinout.list')}</summary>
            <table>
              <thead>
                <tr>
                  <th scope="col">{t('pinout.col.pin')}</th>
                  <th scope="col">{t('pinout.col.name')}</th>
                  <th scope="col">{t('pinout.col.also')}</th>
                </tr>
              </thead>
              <tbody>
                {HEADER.map((h) => {
                  const pin = h.gp !== undefined ? profile.pins.find((p) => p.gp === h.gp) : undefined;
                  const also = pin
                    ? [pin.adc !== undefined ? `ADC${pin.adc}` : '', `I2C${pin.i2c.bus} ${pin.i2c.role.toUpperCase()}`].filter(Boolean).join(', ')
                    : '';
                  return (
                    <tr key={h.physical}>
                      <td>{h.physical}</td>
                      <td>{h.label}</td>
                      <td>{also}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </details>
        </div>
      </div>
    </Dialog>
  );
}
