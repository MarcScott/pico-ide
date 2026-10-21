/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// A Blocks project and its Python copy (MODE 02, MODE 03): the header moves
// between them, and the copy button opens the copy that is already there
// instead of making another. Needs no Pico.
import { test, expect, type Page } from '@playwright/test';
import { setEditorText } from './helpers';

const projectMenu = (page: Page, item: string) =>
  page.locator('.project-button').click().then(() => page.getByRole('menuitem', { name: item }).click());

async function projectNames(page: Page): Promise<string[]> {
  await projectMenu(page, 'Open a project…');
  const rows = page.getByRole('dialog', { name: 'Your projects' }).locator('.project-list li strong');
  await expect(rows.first()).toBeVisible();
  const names = await rows.allInnerTexts();
  await page.keyboard.press('Escape');
  return names.sort();
}

test('MODE 02 and MODE 03: switch between blocks and their Python copy, and reopen the copy', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.project-button')).toContainText('Blink an LED');
  await projectMenu(page, 'New project');
  const np = page.getByRole('dialog', { name: 'New project' });
  await np.getByLabel('Project name').fill('Doorbell');
  await np.getByText('Button and LED').click();
  await np.getByRole('button', { name: 'Create project' }).click();
  await expect(page.locator('.preview .cm-content')).toContainText('button = Button(14)');
  const code = await page.locator('.preview .cm-content').innerText();
  const modes = page.getByRole('group', { name: 'Blocks project and its Python copy' });
  const current = modes.locator('[aria-current="true"]');
  await expect(modes).toHaveCount(0);

  // Make the copy and change it, then go back to the blocks from the header.
  await page.getByRole('button', { name: 'Create Python copy' }).click();
  await expect(page.locator('.project-button')).toContainText('Doorbell (Python)');
  await expect(current).toHaveText('Python');
  await setEditorText(page, '# my change\n' + code);
  await modes.getByRole('button', { name: 'Blocks' }).click();
  await expect(page.locator('.project-button')).toHaveText('Doorbell');
  await expect(current).toHaveText('Blocks');
  await expect(page.locator('.preview .cm-content')).toContainText('button = Button(14)');
  expect(await page.locator('.preview .cm-content').innerText()).toBe(code);

  // Python again from the header: the change is still there.
  await modes.getByRole('button', { name: 'Python' }).click();
  await expect(page.locator('.project-button')).toContainText('Doorbell (Python)');
  await expect(page.locator('.code-host .cm-content')).toContainText('# my change');

  // The button under the preview opens the same copy instead of making another one.
  await modes.getByRole('button', { name: 'Blocks' }).click();
  await expect(page.getByRole('button', { name: 'Create Python copy' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Open Python copy' }).click();
  await expect(page.locator('.project-button')).toContainText('Doorbell (Python)');
  await expect(page.locator('.code-host .cm-content')).toContainText('# my change');
  expect(await projectNames(page)).toEqual(['Blink an LED', 'Doorbell', 'Doorbell (Python)']);

  // Change the blocks. The button now asks: open the copy as it is, or make a new one.
  await modes.getByRole('button', { name: 'Blocks' }).click();
  await page.getByRole('button', { name: 'Add a component' }).click();
  await page.getByRole('menuitem', { name: 'Distance sensor' }).click();
  await page.getByRole('dialog', { name: 'Add a distance sensor' }).getByRole('button', { name: 'Add' }).click();
  await expect(page.locator('.preview')).toContainText('DistanceSensor');
  const ask = page.getByRole('alertdialog', { name: 'Your blocks have changed' });

  await page.getByRole('button', { name: 'Open Python copy' }).click();
  await expect(ask).toContainText('“Doorbell (Python)”');
  await page.keyboard.press('Escape');
  await expect(ask).toHaveCount(0);
  await expect(page.locator('.project-button')).toHaveText('Doorbell');

  await page.getByRole('button', { name: 'Open Python copy' }).click();
  await ask.getByRole('button', { name: 'Open Python copy' }).click();
  await expect(page.locator('.project-button')).toContainText('Doorbell (Python)');
  await expect(page.locator('.code-host .cm-content')).toContainText('# my change');
  await expect(page.locator('.code-host .cm-content')).not.toContainText('DistanceSensor');

  await modes.getByRole('button', { name: 'Blocks' }).click();
  await page.getByRole('button', { name: 'Open Python copy' }).click();
  await ask.getByRole('button', { name: 'Make a new Python copy' }).click();
  await expect(page.locator('.project-button')).toContainText('Doorbell (Python 2)');
  await expect(page.locator('.code-host .cm-content')).toContainText('DistanceSensor');
  expect(await projectNames(page)).toEqual(['Blink an LED', 'Doorbell', 'Doorbell (Python 2)', 'Doorbell (Python)']);

  // The header and the button now go to the new copy, and do not ask again.
  await modes.getByRole('button', { name: 'Blocks' }).click();
  await modes.getByRole('button', { name: 'Python' }).click();
  await expect(page.locator('.project-button')).toContainText('Doorbell (Python 2)');
  await modes.getByRole('button', { name: 'Blocks' }).click();
  await page.getByRole('button', { name: 'Open Python copy' }).click();
  await expect(page.locator('.project-button')).toContainText('Doorbell (Python 2)');

  // A project with no copy shows only its own mode.
  await projectMenu(page, 'Open a project…');
  await page.getByRole('dialog', { name: 'Your projects' }).locator('.project-list li').filter({ hasText: 'Blink an LED' }).getByRole('button', { name: 'Open', exact: true }).click();
  await expect(page.locator('.project-button')).toHaveText('Blink an LED');
  await expect(modes).toHaveCount(0);
  await expect(page.locator('.mode-badge').first()).toContainText('Blocks');
});
