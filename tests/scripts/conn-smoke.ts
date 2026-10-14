/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { NodeSerialChannel } from '../hardware/node-channel';
import { ConnectionManager, RUN_DIR } from '../../src/transport/connection';
import { delay } from '../../src/transport/repl';

const out: string[] = [];
const mgr = new ConnectionManager({ write: (t, k) => { out.push(t); process.stdout.write(`[${k}] ${JSON.stringify(t)}\n`); } });
const board = await mgr.connect(() => NodeSerialChannel.open(process.env.PICO_PORT ?? '/dev/cu.usbmodem11401'));
console.log('connected', board.machine, mgr.state.value);

// 1. Run a program with a helper module in the run dir
let r = await mgr.runProgram("import helper\nprint('answer', helper.answer())\nimport os\nprint(os.getcwd())\n", async (ctx) => {
  await ctx.fs.write(RUN_DIR + '/helper.py', new TextEncoder().encode('def answer():\n    return 42\n'));
}, { workingDir: RUN_DIR });
console.log('run 1', r, mgr.state.value);

// 2. Error with traceback from module
r = await mgr.runProgram("import helper\nhelper.boom()\n", async (ctx) => {
  await ctx.fs.write(RUN_DIR + '/helper.py', new TextEncoder().encode('def answer():\n    return 42\n\ndef boom():\n    x = 1\n    return x / 0\n'));
}, { workingDir: RUN_DIR });
console.log('run 2', r);

// 3. Stop a loop
const p3 = mgr.runProgram("import time\nwhile True:\n    time.sleep(0.1)\n", async () => {}, {});
await delay(600);
console.log('state while running', mgr.state.value);
try { await mgr.exclusive('x', async () => 1); } catch (e: any) { console.log('exclusive while running ->', e.code); }
const s3 = await mgr.stop();
console.log('stop 3', s3, await p3, mgr.state.value);

// 4. Program that refuses Ctrl-C for ~6 seconds, then exits by itself
const p4 = mgr.runProgram("import time\nt=time.ticks_ms()\nwhile time.ticks_diff(time.ticks_ms(), t) < 6000:\n    try:\n        time.sleep(0.05)\n    except KeyboardInterrupt:\n        print('ignored Ctrl-C')\nprint('done stubborn')\n", async () => {});
await delay(500);
const s4 = await mgr.stop(2, 1000);
console.log('stop 4 (expect not acknowledged)', s4, mgr.state.value);
console.log('stubborn outcome', await p4, mgr.state.value);

// 5. REPL commands keep state
console.log('repl a', await mgr.runReplCommand('a = 6 * 7'));
console.log('repl a?', await mgr.runReplCommand('a'));
console.log('repl err', await mgr.runReplCommand('a / 0'));
console.log('repl multi', await mgr.runReplCommand('for i in range(3):\n    print(i)'));

// 6. Generated cleanup on stop (finally)
const p6 = mgr.runProgram("from machine import Pin\nimport time\nled = Pin('LED', Pin.OUT)\ntry:\n    while True:\n        led.toggle()\n        time.sleep(0.1)\nfinally:\n    led.off()\n    print('cleaned up')\n", async () => {});
await delay(800);
console.log('stop 6', await mgr.stop(), await p6);

// 7. restart runtime
console.log('restart', await mgr.restartRuntime());
console.log('a after restart', await mgr.runReplCommand('print(globals().get("a"))'));

await mgr.exclusive('cleanup', async (ctx) => { await ctx.fs.removeTree('/.pico-ide'); });
await mgr.disconnect();
console.log('final state', mgr.state.value);
