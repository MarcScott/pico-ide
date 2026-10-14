/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { NodeSerialChannel } from '../hardware/node-channel';
import { RawRepl, delay } from '../../src/transport/repl';

const ch = await NodeSerialChannel.open(process.env.PICO_PORT ?? '/dev/cu.usbmodem11401');
const repl = new RawRepl(ch);
repl.onUnsolicited = (b) => process.stdout.write('[unsolicited] ' + JSON.stringify(new TextDecoder().decode(b)) + '\n');
let t = Date.now();
const discarded = await repl.enterRawRepl();
console.log('entered raw repl in', Date.now() - t, 'ms; discarded', JSON.stringify(discarded));
t = Date.now();
const r = await repl.exec("import sys\nprint(sys.implementation)");
console.log('exec', Date.now() - t, 'ms', JSON.stringify(r));
try { await repl.exec("1/0"); } catch (e: any) { console.log('expected error:', e.code, e.exceptionType, JSON.stringify(e.traceback)); }
t = Date.now();
await repl.softReset((s) => console.log('boot output', s));
console.log('soft reset', Date.now() - t, 'ms');
// big code via raw paste
const big = 'x = 0\n' + Array.from({length: 400}, (_, i) => `x += ${i}`).join('\n') + '\nprint(x)';
t = Date.now();
const r2 = await repl.exec(big);
console.log('big exec', big.length, 'bytes', Date.now() - t, 'ms ->', r2.stdout.trim());
// run + interrupt
const p = repl.run("import time\nn=0\nwhile True:\n    print('tick', n)\n    n += 1\n    time.sleep(0.2)\n", { onStdout: (s) => process.stdout.write('  out: ' + JSON.stringify(s) + '\n') });
await delay(900);
await repl.sendInterrupt();
const rr = await p;
console.log('run result stderr:', JSON.stringify(rr.stderr));
// input()
const p2 = repl.run("name = input('Name? ')\nprint('Hello', name)", { onStdout: (s) => process.stdout.write('  out2: ' + JSON.stringify(s) + '\n') });
await delay(300);
await repl.sendInput('Pico\r');
console.log('input run', JSON.stringify(await p2));
// compile single for REPL-like eval
const r3 = await repl.exec("exec(compile('1+2', '<stdin>', 'single'))");
console.log('single:', JSON.stringify(r3.stdout));
// syntax error during raw paste
try { await repl.exec("def f(:\n  pass"); } catch (e: any) { console.log('syntax error:', JSON.stringify(e.traceback)); }
const r4 = await repl.exec("print('still alive')");
console.log(r4.stdout.trim());
await repl.exitRawRepl();
await delay(200);
await ch.close();
