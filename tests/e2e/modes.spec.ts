/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// A Blocks project and its Python copy (MODE 02, MODE 03): the header moves
// between them, and the copy button opens the copy that is already there
// instead of making another. Changed blocks update the copy, after asking if
// that would lose changes made to its code. Needs no Pico.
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

/** Add a distance sensor, which changes the Python the blocks make. */
async function addDistanceSensor(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: 'Add a component' }).click();
  await page.getByRole('menuitem', { name: 'Distance sensor' }).click();
  await page.getByRole('dialog', { name: 'Add a distance sensor' }).getByRole('button', { name: 'Add' }).click();
  await expect(page.locator('.preview')).toContainText(name);
}

test('MODE 02 and MODE 03: switch between blocks and their Python copy, which follows the blocks', async ({ page }) => {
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
  const pythonCode = page.locator('.code-host .cm-content');
  await expect(modes).toHaveCount(0);

  // Make the copy, then move between it and the blocks from the header.
  await page.getByRole('button', { name: 'Create Python copy' }).click();
  await expect(page.locator('.project-button')).toContainText('Doorbell (Python)');
  await expect(current).toHaveText('Python');
  await expect(pythonCode).toContainText('button = Button(14)');
  await modes.getByRole('button', { name: 'Blocks' }).click();
  await expect(page.locator('.project-button')).toHaveText('Doorbell');
  await expect(current).toHaveText('Blocks');
  await expect(page.locator('.preview .cm-content')).toContainText('button = Button(14)');
  expect(await page.locator('.preview .cm-content').innerText()).toBe(code);

  // Change the blocks. The button opens the same copy, updated to match, without asking.
  await expect(page.getByRole('button', { name: 'Create Python copy' })).toHaveCount(0);
  await addDistanceSensor(page, 'DistanceSensor');
  await page.getByRole('button', { name: 'Open Python copy' }).click();
  await expect(page.locator('.project-button')).toContainText('Doorbell (Python)');
  await expect(pythonCode).toContainText('DistanceSensor');
  await expect(page.locator('.console')).toContainText('Updated “Doorbell (Python)” to match your blocks.');
  expect(await projectNames(page)).toEqual(['Blink an LED', 'Doorbell', 'Doorbell (Python)']);

  // Change the copy's code. Unchanged blocks leave it alone.
  const updated = await pythonCode.innerText();
  await setEditorText(page, '# my change\n' + updated);
  await modes.getByRole('button', { name: 'Blocks' }).click();
  await modes.getByRole('button', { name: 'Python' }).click();
  await expect(page.locator('.project-button')).toContainText('Doorbell (Python)');
  await expect(pythonCode).toContainText('# my change');

  // Change the blocks again. Updating would lose the code change, so it asks first.
  await modes.getByRole('button', { name: 'Blocks' }).click();
  await addDistanceSensor(page, 'distance2');
  const ask = page.getByRole('alertdialog', { name: 'Update your Python copy?' });

  await modes.getByRole('button', { name: 'Python' }).click();
  await expect(ask).toContainText('“Doorbell (Python)”');
  await page.keyboard.press('Escape');
  await expect(ask).toHaveCount(0);
  await expect(page.locator('.project-button')).toHaveText('Doorbell');

  await page.getByRole('button', { name: 'Open Python copy' }).click();
  await ask.getByRole('button', { name: 'Open it without updating' }).click();
  await expect(page.locator('.project-button')).toContainText('Doorbell (Python)');
  await expect(pythonCode).toContainText('# my change');
  await expect(pythonCode).not.toContainText('distance2');

  await modes.getByRole('button', { name: 'Blocks' }).click();
  await page.getByRole('button', { name: 'Open Python copy' }).click();
  await ask.getByRole('button', { name: 'Update it' }).click();
  await expect(page.locator('.project-button')).toContainText('Doorbell (Python)');
  await expect(pythonCode).toContainText('distance2');
  await expect(pythonCode).not.toContainText('# my change');
  expect(await projectNames(page)).toEqual(['Blink an LED', 'Doorbell', 'Doorbell (Python)']);

  // Now that it matches, going back and forth does not ask again.
  await modes.getByRole('button', { name: 'Blocks' }).click();
  await modes.getByRole('button', { name: 'Python' }).click();
  await expect(page.locator('.project-button')).toContainText('Doorbell (Python)');
  await expect(ask).toHaveCount(0);

  // A project with no copy shows only its own mode.
  await projectMenu(page, 'Open a project…');
  await page.getByRole('dialog', { name: 'Your projects' }).locator('.project-list li').filter({ hasText: 'Blink an LED' }).getByRole('button', { name: 'Open', exact: true }).click();
  await expect(page.locator('.project-button')).toHaveText('Blink an LED');
  await expect(modes).toHaveCount(0);
  await expect(page.locator('.mode-badge').first()).toContainText('Blocks');
});
