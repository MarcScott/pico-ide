/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// AT 19: projects saved on the Pico (FILE 03, FILE 04) and choosing which one
// runs on power up (RUN 03), against a real Pico through the real interface.
// The Pico's own main.py goes back afterwards, and /projects and /backup are
// put back as they were (see protectBoard).
import { test, expect, type Page } from '@playwright/test';
import { installSerialBridge, type Bridge } from './serial-bridge';
import { PORT, connect, consoleOut, newPythonProject, newStarterProject, protectBoard, putTestMainPy, restoreBoard, setEditorText, status, waitForPort, withBoard } from './helpers';

test.skip(!PORT, 'Set PICO_PORT to run the Pico projects tests');
test.describe.configure({ mode: 'serial' });

let ownMain: string | null = null;
test.beforeAll(async () => {
  await protectBoard(['/main.py'], ['/projects', '/backup']);
  await putTestMainPy();
  // A folder in /projects that the IDE did not make.
  await withBoard(async (fs) => {
    await fs.mkdirs('/projects/My scripts');
    await fs.write('/projects/My scripts/notes.txt', new TextEncoder().encode('mine\n'));
    ownMain = await fs.hash('/main.py');
  });
});

test.afterAll(async () => {
  await restoreBoard();
});

let bridge: Bridge | null = null;
test.afterEach(async ({ page }) => {
  await page.close();
  await bridge?.close();
  bridge = null;
});

async function start(page: Page, context: import('@playwright/test').BrowserContext) {
  bridge = await installSerialBridge(context, PORT!);
  await page.goto('/');
  await expect(page.locator('.toolbar')).toBeVisible();
}

async function openSaveDialog(page: Page) {
  await page.locator('.project-button').click();
  await page.getByRole('menuitem', { name: 'Save to Pico…' }).click();
  return page.getByRole('dialog', { name: 'Save to Pico' });
}

async function openPowerUpDialog(page: Page) {
  await page.getByRole('button', { name: 'More options' }).click();
  await page.getByRole('menuitem', { name: 'Run on power up…' }).click();
  return page.getByRole('dialog', { name: 'Run on power up' });
}

/** Restart the Pico as if it had been unplugged, and wait for its startup program to finish. */
async function restartPico(page: Page) {
  const input = page.getByLabel('Type a MicroPython command and press Enter');
  await input.fill("__import__('machine').reset()");
  await input.press('Enter');
  await expect(consoleOut(page)).toContainText('The Pico was disconnected', { timeout: 15_000 });
  await waitForPort();
  await page.waitForTimeout(2000);
}

const readText = async (path: string) => withBoard(async (fs) => ((await fs.stat(path)) ? new TextDecoder().decode(await fs.read(path)) : null));

const weather = {
  'main.py': "import helper\nwith open('ran.txt', 'w') as f:\n    f.write(helper.word())\n",
  'helper.py': "def word():\n    return 'weather'\n",
};
const counter = { 'main.py': "with open('ran.txt', 'w') as f:\n    f.write('counter')\n" };

test('AT 19: save projects side by side, update one, and refuse names already used', async ({ page, context }) => {
  await start(page, context);
  await newStarterProject(page, 'Blink', 'Blink an LED');
  await connect(page);
  await expect(page.locator('.statusbar')).toContainText('Not saved on this Pico');

  // A Blocks project, saved under its own name.
  let save = await openSaveDialog(page);
  await expect(save.getByLabel('Name on the Pico')).toHaveValue('Blink');
  await expect(save).toContainText('/projects/Blink/');
  await expect(save).toContainText('This will be a new folder on the Pico.');
  await expect(save.getByLabel('Run this project when the Pico has power')).not.toBeChecked();
  await save.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(consoleOut(page)).toContainText('Saved on the Pico as “Blink” (/projects/Blink).');
  await expect(page.locator('.statusbar')).toContainText('Saved on this Pico as “Blink”');

  // Two Python projects next to it.
  await newPythonProject(page, 'Weather', weather);
  save = await openSaveDialog(page);
  await expect(save).toContainText('Also on this Pico: “Blink”');
  // Names the IDE did not make, or another project uses, are refused or need a choice.
  await save.getByLabel('Name on the Pico').fill('my SCRIPTS');
  await expect(save).toContainText('the IDE did not make it');
  await expect(save.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await save.getByLabel('Name on the Pico').fill('blink');
  await expect(save).toContainText('A different project is already saved on the Pico as “Blink”');
  await expect(save.getByLabel('Keep a copy of the old “Blink” in a backup folder on the Pico')).toBeChecked();
  await expect(save.getByRole('button', { name: 'Replace' })).toBeVisible();
  await save.getByLabel('Name on the Pico').fill('what?');
  await expect(save).toContainText('Use letters, numbers, spaces, dashes and underscores.');
  await save.getByLabel('Name on the Pico').fill('Weather');
  await save.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(consoleOut(page)).toContainText('Saved on the Pico as “Weather”');

  await newPythonProject(page, 'Counter', counter);
  save = await openSaveDialog(page);
  await save.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(consoleOut(page)).toContainText('Saved on the Pico as “Counter”');

  // Changing a project and saving again updates its folder.
  await page.getByRole('tab', { name: 'main.py' }).click();
  await setEditorText(page, "with open('ran.txt', 'w') as f:\n    f.write('counter 2')\n");
  await expect(page.locator('.statusbar')).toContainText('Changed since saved on this Pico as “Counter”');
  save = await openSaveDialog(page);
  await expect(save.getByLabel('Name on the Pico')).toHaveValue('Counter');
  await expect(save).toContainText('This project is already saved on the Pico with this name. Saving updates it.');
  await save.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('.statusbar')).toContainText('Saved on this Pico as “Counter”');

  // The Pico files panel shows them as projects.
  await page.getByRole('tab', { name: 'On the Pico' }).click();
  await page.locator('.file-tree').getByRole('button', { name: /^projects/ }).click();
  await expect(page.locator('.file-tree')).toContainText('Weather');

  await page.getByRole('button', { name: 'Disconnect' }).click();
  await expect(status(page)).toHaveText(/Not connected/);
  const onPico = await withBoard(async (fs) => ({
    projects: (await fs.list('/projects')).map((e) => e.name),
    blink: (await fs.list('/projects/Blink')).map((e) => e.name),
    weather: (await fs.list('/projects/Weather')).map((e) => e.name),
    counter: new TextDecoder().decode(await fs.read('/projects/Counter/main.py')),
    mine: (await fs.list('/projects/My scripts')).map((e) => e.name),
    main: await fs.hash('/main.py'),
  }));
  expect(onPico.projects).toEqual(['Blink', 'Counter', 'My scripts', 'Weather']);
  expect(onPico.blink).toEqual(['blocks.json', 'main.py', 'project.json']);
  expect(onPico.weather).toEqual(['helper.py', 'main.py', 'project.json']);
  expect(onPico.counter).toContain('counter 2');
  expect(onPico.mine).toEqual(['notes.txt']);
  // Saving never changes main.py.
  expect(onPico.main).toBe(ownMain);
});

test('AT 19: open saved projects from the Pico in a fresh browser', async ({ page, context }) => {
  await start(page, context);
  await connect(page);
  await page.locator('.project-button').click();
  await page.getByRole('menuitem', { name: 'Open from Pico…' }).click();
  let open = page.getByRole('dialog', { name: 'Open from Pico' });
  await expect(open.getByRole('radio')).toHaveCount(3);
  await expect(open).not.toContainText('My scripts');
  await open.getByRole('radio', { name: /Blink/ }).check();
  await open.getByRole('button', { name: 'Open', exact: true }).click();
  await expect(consoleOut(page)).toContainText('Opened “Blink” from the Pico.');
  await expect(page.locator('.project-button')).toContainText('Blink');
  await expect(page.locator('.mode-badge, .mode-switch').first()).toContainText('Blocks');
  await expect(page.locator('.blocklyMainBackground')).toBeVisible();
  expect(await page.locator('.blocklyDraggable').count()).toBeGreaterThan(1);
  await expect(page.locator('.statusbar')).toContainText('Saved on this Pico as “Blink”');

  await page.locator('.project-button').click();
  await page.getByRole('menuitem', { name: 'Open from Pico…' }).click();
  open = page.getByRole('dialog', { name: 'Open from Pico' });
  await open.getByRole('radio', { name: /Weather/ }).check();
  await open.getByRole('button', { name: 'Open', exact: true }).click();
  await expect(page.getByRole('tab', { name: 'helper.py' })).toBeVisible();
  await expect(page.locator('.code-host .cm-content')).toContainText('import helper');

  // Opening it again asks which copy to keep.
  await page.locator('.project-button').click();
  await page.getByRole('menuitem', { name: 'Open from Pico…' }).click();
  open = page.getByRole('dialog', { name: 'Open from Pico' });
  await open.getByRole('radio', { name: /Blink/ }).check();
  await open.getByRole('button', { name: 'Open', exact: true }).click();
  const which = page.getByRole('alertdialog', { name: 'This project is already in this browser' });
  await which.getByRole('button', { name: 'Open the one in this browser' }).click();
  await expect(page.locator('.project-button')).toContainText('Blink');
});

test('AT 19: the chosen project runs on power up', async ({ page, context }) => {
  await start(page, context);
  await connect(page);
  const chooser = await openPowerUpDialog(page);
  await expect(chooser).toContainText('Now the Pico runs its own main.py');
  await chooser.getByRole('radio', { name: /Weather/ }).check();
  await expect(chooser).toContainText('The Pico’s own main.py will be replaced.');
  await chooser.getByRole('button', { name: 'Choose' }).click();
  await expect(consoleOut(page)).toContainText('“Weather” will run when the Pico has power.');
  await restartPico(page);
  // Weather ran in its own folder and found its second module there; Counter did not run.
  expect(await readText('/projects/Weather/ran.txt')).toBe('weather');
  expect(await readText('/projects/Counter/ran.txt')).toBeNull();
});

test('AT 19: choosing another project changes what runs; Nothing stops it', async ({ page, context }) => {
  await withBoard((fs) => fs.removeIfExists('/projects/Weather/ran.txt'));
  await start(page, context);
  await connect(page);
  let chooser = await openPowerUpDialog(page);
  await expect(chooser).toContainText('Now “Weather” runs on power up.');
  await chooser.getByRole('radio', { name: /Counter/ }).check();
  await chooser.getByRole('button', { name: 'Choose' }).click();
  await expect(consoleOut(page)).toContainText('“Counter” will run when the Pico has power.');
  // The files panel says which project main.py starts.
  await page.getByRole('tab', { name: 'On the Pico' }).click();
  await expect(page.locator('.file-tree')).toContainText('runs “Counter” on power up');
  await restartPico(page);
  expect(await readText('/projects/Counter/ran.txt')).toBe('counter 2');
  expect(await readText('/projects/Weather/ran.txt')).toBeNull();

  // Nothing: main.py, which the IDE made, is removed.
  await connect(page);
  chooser = await openPowerUpDialog(page);
  await chooser.getByRole('radio', { name: 'Nothing' }).check();
  await chooser.getByRole('button', { name: 'Choose' }).click();
  await expect(consoleOut(page)).toContainText('Nothing will run when the Pico has power.');
  await page.getByRole('button', { name: 'Disconnect' }).click();
  await expect(status(page)).toHaveText(/Not connected/);
  expect(await readText('/main.py')).toBeNull();
  // The Pico's own main.py was kept in the backup folder when Weather replaced it.
  const backups = await withBoard(async (fs) => (await fs.list('/backup')).map((e) => e.path));
  const kept = await withBoard(async (fs) => {
    for (const b of backups) if (await fs.stat(`${b}/main.py`)) return fs.hash(`${b}/main.py`);
    return null;
  });
  expect(kept).toBe(ownMain);
});
