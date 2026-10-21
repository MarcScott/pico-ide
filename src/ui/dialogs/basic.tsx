/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Confirm, prompt and alert dialogs. Blockly's own prompts (rename variable,
// delete variable) are routed here so they look the same and are translated.

import { useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { Button, Dialog, Notice } from '../kit';
import { showDialog } from '../../app/state';
import { t } from '../../i18n';

export function confirm(opts: {
  title: string;
  message: ComponentChildren;
  confirmLabel: string;
  danger?: boolean;
  cancelLabel?: string;
}): Promise<boolean> {
  return showDialog<boolean>((close) => (
    <Dialog
      title={opts.title}
      role="alertdialog"
      onClose={() => close(false)}
      actions={
        <>
          <Button label={opts.cancelLabel ?? t('common.cancel')} onClick={() => close(false)} />
          <Button variant={opts.danger ? 'danger' : 'primary'} label={opts.confirmLabel} onClick={() => close(true)} />
        </>
      }
    >
      <div class="dialog-message">{opts.message}</div>
    </Dialog>
  ));
}

/** Ask which of several things to do. Resolves to the chosen value, or null when cancelled. */
export function choose<T extends string>(opts: {
  title: string;
  message: ComponentChildren;
  options: { value: T; label: string; variant?: 'primary' | 'danger' }[];
}): Promise<T | null> {
  return showDialog<T | null>((close) => (
    <Dialog
      title={opts.title}
      role="alertdialog"
      onClose={() => close(null)}
      actions={
        <>
          <Button label={t('common.cancel')} onClick={() => close(null)} />
          {opts.options.map((o) => (
            <Button key={o.value} variant={o.variant ?? 'plain'} label={o.label} onClick={() => close(o.value)} />
          ))}
        </>
      }
    >
      <div class="dialog-message">{opts.message}</div>
    </Dialog>
  ));
}

export function alertDialog(opts: { title: string; message: ComponentChildren; kind?: 'info' | 'warning' | 'error' | 'success' }): Promise<void> {
  return showDialog<void>((close) => (
    <Dialog
      title={opts.title}
      role="alertdialog"
      onClose={() => close()}
      actions={<Button variant="primary" label={t('common.ok')} onClick={() => close()} />}
    >
      {opts.kind ? <Notice kind={opts.kind}>{opts.message}</Notice> : <div class="dialog-message">{opts.message}</div>}
    </Dialog>
  ));
}

export function prompt(opts: {
  title: string;
  label: string;
  value?: string;
  confirmLabel?: string;
  validate?: (value: string) => string | null;
}): Promise<string | null> {
  return showDialog<string | null>((close) => <PromptDialog {...opts} close={close} />);
}

function PromptDialog(props: {
  title: string;
  label: string;
  value?: string;
  confirmLabel?: string;
  validate?: (value: string) => string | null;
  close: (v: string | null) => void;
}) {
  const [value, setValue] = useState(props.value ?? '');
  const [touched, setTouched] = useState(false);
  const error = props.validate ? props.validate(value) : value.trim() ? null : t('common.required');
  const submit = (e: Event) => {
    e.preventDefault();
    setTouched(true);
    if (!error) props.close(value.trim());
  };
  return (
    <Dialog title={props.title} onClose={() => props.close(null)}>
      <form onSubmit={submit} class="form">
        <label class="field">
          <span>{props.label}</span>
          <input
            type="text"
            value={value}
            data-autofocus
            aria-invalid={touched && !!error}
            aria-describedby={touched && error ? 'prompt-error' : undefined}
            onInput={(e) => setValue((e.target as HTMLInputElement).value)}
            onFocus={(e) => (e.target as HTMLInputElement).select()}
          />
        </label>
        {touched && error && (
          <p id="prompt-error" class="field-error" role="alert">
            {error}
          </p>
        )}
        <div class="dialog-actions">
          <Button label={t('common.cancel')} onClick={() => props.close(null)} />
          <Button type="submit" variant="primary" label={props.confirmLabel ?? t('common.ok')} />
        </div>
      </form>
    </Dialog>
  );
}
