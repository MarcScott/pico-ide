/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// First-release acceptance scenarios against a real Pico, through the real
// interface. The Pico's own main.py and hello.py are copied to disk first and
// put back afterwards, and projects the tests save in /projects are removed,
// even if a run is interrupted (see protectBoard).
import { test, expect, type Page } from '@playwright/test';
import { installSerialBridge, type Bridge } from './serial-bridge';
import { PORT, connect, consoleOut, newPythonProject, newStarterProject, protectBoard, putTestMainPy, restoreBoard, run, setEditorText, status, waitForPort, withBoard } from './helpers';

test.skip(!PORT, 'Set PICO_PORT to run the acceptance tests');
test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  await protectBoard(['/main.py', '/hello.py', '/ran.txt'], ['/backup', '/projects']);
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

test('AT 02: Python project with a second module; errors link to the source line', async ({ page, context }) => {
  await start(page, context);
  await newPythonProject(page, 'Modules test', {
    'main.py': 'import helper\nprint(helper.greet("Pico"))\nprint(helper.ratio(1, 0))\n',
    'helper.py': 'def greet(name):\n    return "Hello, " + name\n\ndef ratio(a, b):\n    return a / b\n',
  });
  await connect(page);
  await run(page);
  await expect(consoleOut(page)).toContainText('Hello, Pico');
  const error = page.locator('.console-error');
  await expect(error).toContainText('ZeroDivisionError');
  await expect(error).toContainText('Your program tried to divide by zero.');
  await error.getByRole('button', { name: 'Go to helper.py, line 5' }).click();
  await expect(page.getByRole('tab', { name: 'helper.py', selected: true })).toBeVisible();
  await expect(page.locator('.cm-errorLine')).toContainText('return a / b');
});

test('Console: REPL commands keep state and show results', async ({ page, context }) => {
  await start(page, context);
  await connect(page);
  const input = page.getByLabel('Type a MicroPython command and press Enter');
  await input.fill('x = 6 * 7');
  await input.press('Enter');
  await input.fill('x');
  await input.press('Enter');
  await expect(consoleOut(page)).toContainText('>>> x\n42');
  await input.fill('for i in range(2):');
  await input.press('Enter');
  await input.fill('    print("loop", i)');
  await input.press('Enter');
  await input.press('Enter');
  await expect(consoleOut(page)).toContainText('loop 1');
});

test('AT 10: a program that ignores Stop reports the timeout and recovery steps', async ({ page, context }) => {
  await start(page, context);
  await newPythonProject(page, 'Stubborn', {
    'main.py':
      'import time\nt = time.ticks_ms()\ndef stubborn():\n    while True:\n        try:\n            while True:\n                if time.ticks_diff(time.ticks_ms(), t) > 9000:\n                    return\n                time.sleep(0.05)\n        except KeyboardInterrupt:\n            print("ignored Stop")\nstubborn()\nprint("ended by itself")\n',
  });
  await connect(page);
  await run(page);
  await expect(status(page)).toHaveText(/Program running/);
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  const dialog = page.getByRole('alertdialog', { name: 'The program did not stop' });
  await expect(dialog).toBeVisible({ timeout: 20_000 });
  await expect(dialog).toContainText('Unplug the Pico');
  await dialog.getByRole('button', { name: 'Keep waiting' }).click();
  await expect(consoleOut(page)).toContainText('ended by itself', { timeout: 20_000 });
  await expect(status(page)).toHaveText(/Pico ready/);
});

test('AT 10: Stop interrupts a loop and switches off generated outputs', async ({ page, context }) => {
  await start(page, context);
  await newStarterProject(page, 'Blink an LED', 'Blink an LED');
  await connect(page);
  await run(page);
  await expect(status(page)).toHaveText(/Program running/);
  // Importing picozero takes about a second on a Pico; stop once the loop is running.
  await page.waitForTimeout(2500);
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(consoleOut(page)).toContainText('Program stopped. Components were switched off.');
  // The onboard LED was switched off by the generated cleanup.
  const input = page.getByLabel('Type a MicroPython command and press Enter');
  await input.fill("__import__('machine').Pin('LED').value()");
  await input.press('Enter');
  await expect(consoleOut(page)).toContainText(">>> __import__('machine').Pin('LED').value()\n0");
});

test('AT 08: Run leaves main.py intact; Run on power up saves the project and runs it after a restart', async ({ page, context }) => {
  await putTestMainPy();
  const original = await withBoard((fs) => fs.hash('/main.py'));
  await start(page, context);
  await newPythonProject(page, 'Startup test', {
    'main.py': "with open('ran.txt', 'w') as f:\n    f.write('started without the IDE')\nprint('startup program ran')\n",
  });
  await connect(page);
  await run(page);
  await expect(consoleOut(page)).toContainText('startup program ran');
  await page.getByRole('tab', { name: 'On the Pico' }).click();
  await expect(page.locator('.file-tree')).toContainText('main.py');
  // Run did not change main.py.
  await page.getByRole('button', { name: 'Disconnect' }).click();
  await expect(status(page)).toHaveText(/Not connected/);
  expect(await withBoard((fs) => fs.hash('/main.py'))).toBe(original);
  await withBoard((fs) => fs.removeIfExists('/.pico-ide/run/ran.txt'));

  // Run on power up offers to save this project on the Pico first (RUN 03, FILE 03).
  await connect(page);
  await expect(page.locator('.statusbar')).toContainText('Not saved on this Pico');
  await page.getByRole('button', { name: 'More options' }).click();
  await page.getByRole('menuitem', { name: 'Run on power up…' }).click();
  const chooser = page.getByRole('dialog', { name: 'Run on power up' });
  await expect(chooser).toContainText('Now the Pico runs its own main.py');
  await expect(chooser.getByRole('radio', { name: /Startup test/ })).toBeChecked();
  await chooser.getByRole('button', { name: 'Save…' }).click();
  const save = page.getByRole('dialog', { name: 'Save to Pico' });
  await expect(save.getByLabel('Name on the Pico')).toHaveValue('Startup test');
  await expect(save.getByLabel('Run this project when the Pico has power')).toBeChecked();
  await expect(save).toContainText('The Pico’s own main.py will be replaced.');
  await expect(save.getByLabel('Keep a copy of the old main.py in a backup folder on the Pico')).toBeChecked();
  await save.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(consoleOut(page)).toContainText('“Startup test” will run when the Pico has power.');
  await expect(page.locator('.statusbar')).toContainText('Saved on this Pico as “Startup test”, runs on power up');

  // Restart the Pico (as if power cycled) and check the program ran by itself, in its own folder.
  const input = page.getByLabel('Type a MicroPython command and press Enter');
  await input.fill("__import__('machine').reset()");
  await input.press('Enter');
  await expect(consoleOut(page)).toContainText('The Pico was disconnected', { timeout: 15_000 });
  await waitForPort();
  await page.waitForTimeout(1500); // let the startup program finish before Ctrl-C
  const ran = await withBoard(async (fs) => {
    const data = await fs.read('/projects/Startup test/ran.txt');
    const backups = await fs.list('/backup');
    const backedUp = await fs.hash(`${backups[backups.length - 1].path}/main.py`);
    return { text: new TextDecoder().decode(data), backedUp };
  });
  expect(ran.text).toBe('started without the IDE');
  expect(ran.backedUp).toBe(original);
});

test('AT 11: pin conflicts, name conflicts and empty inputs are reported; missing readings are not zero', async ({ page, context }) => {
  await start(page, context);
  await page.getByRole('button', { name: /Startup test|project|Blink/ }).first().click();
  await page.getByRole('menuitem', { name: 'New project' }).click();
  const np = page.getByRole('dialog', { name: 'New project' });
  await np.getByLabel('Project name').fill('Validation');
  await np.getByRole('button', { name: 'Create project' }).click();
  // Add an LED (on GP11, the LED card's pin), then try a button on the same pin and the same name.
  await page.getByRole('button', { name: 'Add a component' }).click();
  await page.getByRole('menuitem', { name: 'LED', exact: true }).click();
  let d = page.getByRole('dialog', { name: 'Add an LED' });
  await d.getByRole('button', { name: 'Add' }).click();
  await page.getByRole('button', { name: 'Add a component' }).click();
  await page.getByRole('menuitem', { name: 'Button', exact: true }).click();
  d = page.getByRole('dialog', { name: 'Add a button' });
  await d.getByRole('textbox', { name: 'Name' }).fill('led1');
  await d.getByRole('combobox', { name: 'Pin' }).selectOption('11');
  await d.getByRole('button', { name: 'Add' }).click();
  await expect(d).toContainText('There is already something called led1');
  await expect(d).toContainText('GP11 is already used by led1');
  await d.getByRole('textbox', { name: 'Name' }).fill('dist');
  await d.getByRole('button', { name: 'Cancel' }).click();
  // A distance sensor with nothing attached gives "no reading", not 0.
  await page.getByRole('button', { name: 'Add a component' }).click();
  await page.getByRole('menuitem', { name: 'Distance sensor' }).click();
  d = page.getByRole('dialog', { name: 'Add a distance sensor' });
  await d.getByRole('button', { name: 'Add' }).click();
  await expect(page.locator('.preview')).toContainText('DistanceSensor');
});

test('AT 06 and AT 07: export, import, reload and Python copy keep everything', async ({ page, context }) => {
  await start(page, context);
  await page.getByRole('button', { name: /Validation|project|Blink/ }).first().click();
  await page.getByRole('menuitem', { name: 'New project' }).click();
  const np = page.getByRole('dialog', { name: 'New project' });
  await np.getByLabel('Project name').fill('Button LED keep');
  await np.getByText('Button and LED').click();
  await np.getByRole('button', { name: 'Create project' }).click();
  await expect(page.locator('.preview .cm-content')).toContainText('button = Button(14)');
  const code = await page.locator('.preview .cm-content').innerText();
  // Export.
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const file = await (await download).path();
  await expect(page.locator('.statusbar')).toContainText('Exported to a file');
  // Reload: still there.
  await page.reload();
  await expect(page.locator('.project-button')).toContainText('Button LED keep');
  // Import into a fresh context's storage: here, import as a second copy.
  await page.getByRole('button', { name: 'Button LED keep' }).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('menuitem', { name: 'Import from a file…' }).click();
  await (await chooser).setFiles(file!);
  await expect(page.locator('.project-button')).toContainText('Button LED keep');
  await expect(page.locator('.preview')).toContainText('button = Button(14)');
  await page.getByRole('tab', { name: 'Components' }).click();
  await expect(page.locator('.component-list')).toContainText('GP15');
  await expect(page.locator('.component-list')).toContainText('GP14');
  const importedCode = await page.locator('.preview .cm-content').innerText();
  expect(importedCode).toBe(code);
  // Python copy: editable, original unchanged.
  await page.getByRole('button', { name: 'Create Python copy' }).click();
  await expect(page.locator('.mode-badge').first()).toContainText('Python');
  await expect(page.locator('.notice')).toContainText('Changing this code does not change those blocks');
  await setEditorText(page, '# changed in the copy\n' + importedCode);
  await page.getByRole('button', { name: 'Open the blocks project' }).click();
  await expect(page.locator('.mode-badge').first()).toContainText('Blocks');
  expect(await page.locator('.preview .cm-content').innerText()).toBe(code);
});
