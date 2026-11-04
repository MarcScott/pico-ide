/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Add a component from Detect or Do (BLK 04, BLK 05) and component help
// with a pin diagram and wiring notes (DEV 03).

import { useMemo, useState } from 'preact/hooks';
import * as Blockly from 'blockly/core';
import { Button, Dialog, Notice } from '../kit';
import { showDialog, project } from '../../app/state';
import { t } from '../../i18n';
import { COMPONENT_TYPES, componentType, pinSuits, type ComponentType } from '../../blocks/components';
import { activeWorkspace } from '../../blocks/active';
import { addComponent, isNameTaken, suggestName, usedPins } from '../../blocks/workspace';
import { getProfile, HEADER, i2cFunction, type BoardProfile } from '../../board/profiles';
import { PicoDiagram, type PinMark } from '../PicoDiagram';
import { normaliseLink } from '../../teachable/source';

const PWM_TYPES = new Set(['pico_setup_led', 'pico_setup_rgbled', 'pico_setup_speaker', 'pico_setup_servo', 'pico_setup_pwmout']);

function pwmChannelsInUse(ws: Blockly.Workspace): Map<string, { gp: number; name: string }> {
  const profile = getProfile(project.value?.board);
  const out = new Map<string, { gp: number; name: string }>();
  for (const b of ws.getTopBlocks(false)) {
    const type = COMPONENT_TYPES.find((c) => c.setupBlock === b.type);
    if (!type || !b.isEnabled()) continue;
    const pwm = PWM_TYPES.has(b.type) || (b.type === 'pico_setup_buzzer' && b.getFieldValue('KIND') === 'passive');
    if (!pwm) continue;
    const name = ws.getVariableMap().getVariableById(b.getFieldValue('COMPONENT'))?.getName() ?? '?';
    for (const role of type.pins) {
      const gp = Number(b.getFieldValue(role.field));
      const pin = profile.pins.find((p) => p.gp === gp);
      if (pin) out.set(pin.pwm, { gp, name });
    }
  }
  return out;
}

/** Pins used by the components already set up, labelled with each pin's role, for the pin diagram. */
export function componentPinMarks(ws: Blockly.Workspace, kind: PinMark['kind']): PinMark[] {
  const marks: PinMark[] = [];
  for (const b of ws.getTopBlocks(false)) {
    const type = COMPONENT_TYPES.find((c) => c.setupBlock === b.type);
    if (!type || !b.isEnabled()) continue;
    const name = ws.getVariableMap().getVariableById(b.getFieldValue('COMPONENT'))?.getName() ?? '?';
    for (const role of type.pins) {
      marks.push({ gp: Number(b.getFieldValue(role.field)), label: type.pins.length > 1 ? `${name} ${t(role.labelKey)}` : name, kind });
    }
  }
  return marks;
}

/** I2C buses used by displays already set up, with their pins. */
function i2cBusesInUse(ws: Blockly.Workspace): Map<number, { name: string; sda: number; scl: number }> {
  const out = new Map<number, { name: string; sda: number; scl: number }>();
  for (const b of ws.getTopBlocks(false)) {
    if (b.type !== 'pico_setup_display' || !b.isEnabled()) continue;
    const name = ws.getVariableMap().getVariableById(b.getFieldValue('COMPONENT'))?.getName() ?? '?';
    const sda = Number(b.getFieldValue('SDA'));
    out.set(i2cFunction(sda).bus, { name, sda, scl: Number(b.getFieldValue('SCL')) });
  }
  return out;
}

/** First free pin for each role. SDA and SCL are chosen as a free pair on one I2C bus. */
export function initialPins(type: ComponentType, profile: BoardProfile, used: Map<number, string>): Record<string, number> {
  const chosen: Record<string, number> = {};
  const taken = new Set(used.keys());
  const sda = type.pins.find((r) => r.kind === 'sda');
  const scl = type.pins.find((r) => r.kind === 'scl');
  if (sda && scl) {
    const free = profile.pins.filter((p) => !taken.has(p.gp));
    const pairs = [
      ...sda.preferred.map((gp, i) => [gp, scl.preferred[i]]),
      ...free.filter((p) => p.i2c.role === 'sda').flatMap((a) => free.filter((b) => b.i2c.role === 'scl' && b.i2c.bus === a.i2c.bus).map((b) => [a.gp, b.gp])),
    ];
    const pair = pairs.find(([a, b]) => free.some((p) => p.gp === a) && free.some((p) => p.gp === b)) ?? [sda.preferred[0], scl.preferred[0]];
    [chosen[sda.field], chosen[scl.field]] = pair;
    taken.add(pair[0]).add(pair[1]);
  }
  for (const role of type.pins) {
    if (role.field in chosen) continue;
    const options = profile.pins.filter((p) => pinSuits(role.kind, p)).map((p) => p.gp);
    const pick = [...role.preferred, ...options].find((gp) => options.includes(gp) && !taken.has(gp)) ?? options[0];
    chosen[role.field] = pick;
    taken.add(pick);
  }
  return chosen;
}

export function openAddComponent(typeId: string): Promise<void> {
  const ws = activeWorkspace.value;
  if (!ws) return Promise.resolve();
  return showDialog<void>((close) => <AddComponent typeId={typeId} ws={ws} close={close} />);
}

function AddComponent({ typeId, ws, close }: { typeId: string; ws: Blockly.WorkspaceSvg; close: () => void }) {
  const type = componentType(typeId);
  const profile = getProfile(project.value?.board);
  const used = useMemo(() => usedPins(ws), [ws]);
  const usedMarks = useMemo(() => componentPinMarks(ws, 'used'), [ws]);
  const channels = useMemo(() => pwmChannelsInUse(ws), [ws]);
  const buses = useMemo(() => i2cBusesInUse(ws), [ws]);
  const [name, setName] = useState(() => suggestName(ws, typeId));
  const [pins, setPins] = useState<Record<string, number>>(() => initialPins(type, profile, used));
  const [kind, setKind] = useState('active');
  const [pull, setPull] = useState('down');
  const [max, setMax] = useState(100);
  const [size, setSize] = useState('128x64');
  const [address, setAddress] = useState('0x3C');
  const [link, setLink] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const usesPwm = type.usesPwm || (typeId === 'buzzer' && kind === 'passive');
  const errors: string[] = [];
  const trimmed = name.trim();
  if (!trimmed) errors.push(t('component.err.noName'));
  else if (!/^[\p{L}_][\p{L}\p{N}_ ]*$/u.test(trimmed)) errors.push(t('component.err.badName'));
  else if (isNameTaken(ws, trimmed)) errors.push(t('component.err.nameTaken', { name: trimmed }));
  const values = Object.values(pins);
  if (new Set(values).size !== values.length) errors.push(t('component.err.samePin'));
  for (const gp of values) {
    const user = used.get(gp);
    if (user) errors.push(t('component.err.pinUsed', { pin: `GP${gp}`, name: user }));
    if (usesPwm) {
      const pin = profile.pins.find((p) => p.gp === gp);
      const other = pin ? channels.get(pin.pwm) : undefined;
      if (other && other.gp !== gp) errors.push(t('problem.pwmShared', { pin: `GP${gp}`, otherPin: `GP${other.gp}`, other: other.name, channel: pin!.pwm }));
    }
  }
  if (typeId === 'teachable') {
    // The IDE runs one model with one camera.
    if (ws.getVariableMap().getVariablesOfType(type.varType).length) errors.push(t('problem.teachableOne'));
    if (link.trim() && !normaliseLink(link)) errors.push(t('problem.teachableLink'));
  }
  if (typeId === 'display') {
    const sda = profile.pins.find((p) => p.gp === pins.SDA);
    const scl = profile.pins.find((p) => p.gp === pins.SCL);
    if (sda && scl && sda.i2c.bus !== scl.i2c.bus) {
      errors.push(t('problem.i2cMismatch', { sda: `GP${sda.gp}`, scl: `GP${scl.gp}`, sdaBus: `I2C${sda.i2c.bus}`, sclBus: `I2C${scl.i2c.bus}` }));
    } else if (sda) {
      const other = buses.get(sda.i2c.bus);
      if (other && (other.sda !== pins.SDA || other.scl !== pins.SCL)) errors.push(t('problem.i2cShared', { bus: `I2C${sda.i2c.bus}`, other: other.name }));
    }
  }

  const marks: PinMark[] = [
    ...usedMarks,
    ...type.pins.map((role) => ({ gp: pins[role.field], label: type.pins.length > 1 ? `${trimmed || '?'} ${t(role.labelKey)}` : trimmed || '?', kind: 'selected' as const })),
  ];

  const submit = (e: Event) => {
    e.preventDefault();
    setSubmitted(true);
    if (errors.length) return;
    const options: Record<string, string> = {};
    if (typeId === 'buzzer') options.KIND = kind;
    if (typeId === 'din') options.PULL = pull;
    if (typeId === 'distance') options.MAX = String(max);
    if (typeId === 'display') {
      options.SIZE = size;
      options.ADDRESS = address;
    }
    if (typeId === 'teachable') options.LINK = normaliseLink(link) ?? '';
    addComponent(ws, typeId, trimmed, pins, options);
    close();
  };

  return (
    <Dialog title={t(type.addKey)} wide onClose={() => close()}>
      <form class="form component-form" onSubmit={submit}>
        <div class="component-form-fields">
          <label class="field">
            <span>{t('component.name')}</span>
            <input type="text" value={name} data-autofocus maxLength={30} onInput={(e) => setName((e.target as HTMLInputElement).value)} />
            <span class="muted small">{t('component.nameHint')}</span>
          </label>
          {type.pins.map((role) => (
            <label class="field" key={role.field}>
              <span>{type.pins.length > 1 ? t(role.labelKey) : t('component.pin')}</span>
              <select value={String(pins[role.field])} onChange={(e) => setPins({ ...pins, [role.field]: Number((e.target as HTMLSelectElement).value) })}>
                {profile.pins
                  .filter((p) => pinSuits(role.kind, p))
                  .map((p) => (
                    <option key={p.gp} value={String(p.gp)}>
                      {role.kind === 'sda' || role.kind === 'scl'
                        ? t('component.pinOptionI2c', { gp: p.gp, physical: p.physical, bus: p.i2c.bus })
                        : t('component.pinOption', { gp: p.gp, physical: p.physical })}
                      {used.get(p.gp) ? ` — ${t('component.usedBy', { name: used.get(p.gp)! })}` : ''}
                    </option>
                  ))}
              </select>
              {role.kind === 'adc' && <span class="muted small">{t('component.adcOnly')}</span>}
              {role.kind === 'scl' && <span class="muted small">{t('component.i2cHint')}</span>}
            </label>
          ))}
          {typeId === 'display' && (
            <>
              <fieldset class="choices">
                <legend>{t('component.displaySize')}</legend>
                <label class="choice">
                  <input type="radio" name="size" checked={size === '128x64'} onChange={() => setSize('128x64')} />
                  <span>{t('component.displaySize64')}</span>
                </label>
                <label class="choice">
                  <input type="radio" name="size" checked={size === '128x32'} onChange={() => setSize('128x32')} />
                  <span>{t('component.displaySize32')}</span>
                </label>
              </fieldset>
              <fieldset class="choices">
                <legend>{t('component.displayAddress')}</legend>
                <label class="choice">
                  <input type="radio" name="address" checked={address === '0x3C'} onChange={() => setAddress('0x3C')} />
                  <span>{t('component.displayAddress3C')}</span>
                </label>
                <label class="choice">
                  <input type="radio" name="address" checked={address === '0x3D'} onChange={() => setAddress('0x3D')} />
                  <span>{t('component.displayAddress3D')}</span>
                </label>
              </fieldset>
            </>
          )}
          {typeId === 'buzzer' && (
            <fieldset class="choices">
              <legend>{t('component.buzzerKind')}</legend>
              <label class="choice">
                <input type="radio" name="kind" checked={kind === 'active'} onChange={() => setKind('active')} />
                <span>{t('component.buzzerActive')}</span>
              </label>
              <label class="choice">
                <input type="radio" name="kind" checked={kind === 'passive'} onChange={() => setKind('passive')} />
                <span>{t('component.buzzerPassive')}</span>
              </label>
            </fieldset>
          )}
          {typeId === 'din' && (
            <fieldset class="choices">
              <legend>{t('component.pull')}</legend>
              <label class="choice">
                <input type="radio" name="pull" checked={pull === 'down'} onChange={() => setPull('down')} />
                <span>{t('component.pullDown')}</span>
              </label>
              <label class="choice">
                <input type="radio" name="pull" checked={pull === 'up'} onChange={() => setPull('up')} />
                <span>{t('component.pullUp')}</span>
              </label>
            </fieldset>
          )}
          {typeId === 'teachable' && (
            <label class="field">
              <span>{t('component.teachableLink')}</span>
              <input type="url" dir="ltr" value={link} spellcheck={false} placeholder="https://teachablemachine.withgoogle.com/models/…" onInput={(e) => setLink((e.target as HTMLInputElement).value)} />
              <span class="muted small">{t('component.teachableLinkHint')}</span>
            </label>
          )}
          {typeId === 'distance' && (
            <label class="field">
              <span>{t('component.maxDistance')}</span>
              <input type="number" min={2} max={400} value={max} onInput={(e) => setMax(Number((e.target as HTMLInputElement).value) || 100)} />
            </label>
          )}
          <h3>{t('component.wiring')}</h3>
          <p>{t(type.wiringKey)}</p>
          {submitted && errors.length > 0 && (
            <div role="alert">
              {errors.map((er) => (
                <Notice key={er} kind="error">
                  {er}
                </Notice>
              ))}
            </div>
          )}
        </div>
        {!type.computer && <PicoDiagram marks={marks} title={t('diagram.forComponent', { name: trimmed || t(type.nameKey) })} />}
        <div class="dialog-actions">
          <Button label={t('common.cancel')} onClick={() => close()} />
          <Button type="submit" variant="primary" icon="plus" label={t('component.addButton')} />
        </div>
      </form>
    </Dialog>
  );
}

export function openComponentHelp(typeId: string, name: string, pins: Record<string, number | string>): Promise<void> {
  const type = componentType(typeId);
  const marks: PinMark[] = type.pins.map((role) => ({
    gp: Number(pins[role.field.toLowerCase()]),
    label: type.pins.length > 1 ? `${name} ${t(role.labelKey)}` : name,
    kind: 'selected',
  }));
  return showDialog<void>((close) => (
    <Dialog title={t('component.helpTitle', { name, type: t(type.nameKey) })} wide onClose={() => close()} actions={<Button variant="primary" label={t('common.close')} onClick={() => close()} />}>
      <div class="component-help">
        <div>
          <p>{t(type.helpKey)}</p>
          <h3>{t('component.wiring')}</h3>
          <p>{t(type.wiringKey)}</p>
          <ul class="plain-list">
            {type.pins.map((role) => {
              const gp = Number(pins[role.field.toLowerCase()]);
              const physical = HEADER.find((h) => h.gp === gp)?.physical ?? '?';
              return <li key={role.field}>{t('diagram.pinItem', { label: type.pins.length > 1 ? t(role.labelKey) : name, gp: `GP${gp}`, physical })}</li>;
            })}
          </ul>
          <h3>{t('component.inPython')}</h3>
          <p class="small">
            {type.computer
              ? t('component.inPythonTextComputer', { className: type.className })
              : type.library
                ? t('component.inPythonTextLibrary', { className: type.className, library: type.library })
                : t('component.inPythonText', { className: type.className })}
          </p>
        </div>
        {!type.computer && <PicoDiagram marks={marks} />}
      </div>
    </Dialog>
  ));
}
