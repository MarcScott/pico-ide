/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// An accessible drop-down menu: arrow keys move between items, Escape closes
// and returns focus to the button.

import { useEffect, useRef, useState } from 'preact/hooks';
import { Icon } from './kit';

export interface MenuItem {
  label: string;
  icon?: string;
  onSelect: () => void;
  disabled?: boolean;
  separatorBefore?: boolean;
}

export function Menu(props: { label: string; icon?: string; items: MenuItem[]; buttonClass?: string; showLabel?: boolean }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<Record<string, string>>({});
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const id = useRef(`menu-${Math.random().toString(36).slice(2)}`).current;

  // Position against the viewport so scrolling panels cannot clip the menu.
  const show = () => {
    const r = button.current!.getBoundingClientRect();
    const below = window.innerHeight - r.bottom;
    const style: Record<string, string> = {};
    if (below > 220 || below > r.top) {
      style.top = `${r.bottom + 4}px`;
      style.maxHeight = `${below - 12}px`;
    } else {
      style.bottom = `${window.innerHeight - r.top + 4}px`;
      style.maxHeight = `${r.top - 12}px`;
    }
    if (r.left + r.width / 2 > window.innerWidth / 2) style.right = `${window.innerWidth - r.right}px`;
    else style.left = `${r.left}px`;
    setPos(style);
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const first = list.current?.querySelector<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])');
    first?.focus();
    const onDown = (e: MouseEvent) => {
      if (!list.current?.contains(e.target as Node) && !button.current?.contains(e.target as Node)) setOpen(false);
    };
    const onMove = (e: Event) => {
      if (!list.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('resize', onMove);
    document.addEventListener('scroll', onMove, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('resize', onMove);
      document.removeEventListener('scroll', onMove, true);
    };
  }, [open]);

  const items = () => [...(list.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])') ?? [])];
  const onKey = (e: KeyboardEvent) => {
    const all = items();
    const i = all.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      all[(i + 1) % all.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      all[(i - 1 + all.length) % all.length]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      all[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      all[all.length - 1]?.focus();
    } else if (e.key === 'Escape' || e.key === 'Tab') {
      setOpen(false);
      if (e.key === 'Escape') button.current?.focus();
    }
  };

  return (
    <div class="menu">
      <button
        ref={button}
        type="button"
        class={`btn ${props.buttonClass ?? 'btn-plain'}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={id}
        aria-label={props.showLabel ? undefined : props.label}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            show();
          }
        }}
      >
        {props.icon && <Icon name={props.icon} />}
        {props.showLabel && <span>{props.label}</span>}
      </button>
      {open && (
        <ul ref={list} id={id} role="menu" class="menu-list" style={pos} aria-label={props.label} onKeyDown={onKey}>
          {props.items.map((item) => (
            <>
              {item.separatorBefore && <li role="separator" class="menu-sep" />}
              <li
                role="menuitem"
                tabIndex={-1}
                aria-disabled={item.disabled ? 'true' : undefined}
                class="menu-item"
                onClick={() => {
                  if (item.disabled) return;
                  setOpen(false);
                  button.current?.focus();
                  item.onSelect();
                }}
                onKeyDown={(e) => {
                  if ((e.key === 'Enter' || e.key === ' ') && !item.disabled) {
                    e.preventDefault();
                    setOpen(false);
                    button.current?.focus();
                    item.onSelect();
                  }
                }}
              >
                {item.icon && <Icon name={item.icon} />}
                <span>{item.label}</span>
              </li>
            </>
          ))}
        </ul>
      )}
    </div>
  );
}
