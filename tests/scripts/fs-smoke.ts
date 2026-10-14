/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { NodeSerialChannel } from '../hardware/node-channel';
import { RawRepl } from '../../src/transport/repl';
import { BoardFS } from '../../src/board/fs';
import { identifyBoard, guessProfile } from '../../src/board/identify';
import { setStrayOutputSink } from '../../src/board/protocol';
import { readFileSync } from 'node:fs';

const ch = await NodeSerialChannel.open(process.env.PICO_PORT ?? '/dev/cu.usbmodem11401');
const repl = new RawRepl(ch);
setStrayOutputSink((s) => console.log('[stray]', JSON.stringify(s)));
await repl.enterRawRepl();
const info = await identifyBoard(repl);
console.log(info, guessProfile(info));
const fs = new BoardFS(repl, info.hasSha256);
console.log('root', await fs.list('/'));
const big = readFileSync(process.env.PZ ?? '/dev/null');
const data = new Uint8Array(big);
let t = Date.now();
await fs.write('/ide-test/sub/picozero.py', data, (p) => process.stdout.write(`\r  ${p.done}/${p.total}`));
const dt = Date.now() - t;
console.log(`\nwrote ${data.length} bytes in ${dt} ms = ${(data.length / dt).toFixed(1)} KB/s`);
t = Date.now();
const back = await fs.read('/ide-test/sub/picozero.py');
console.log('read back', back.length, 'bytes in', Date.now() - t, 'ms; equal =', Buffer.compare(Buffer.from(back), big) === 0);
await fs.write('/ide-test/empty.txt', new Uint8Array(0));
await fs.write('/ide-test/unicode é.txt', new TextEncoder().encode('héllo wörld ✓\n'));
console.log('list', await fs.list('/ide-test'));
console.log('hashMany', await fs.hashMany(['/ide-test/empty.txt', '/ide-test/missing.txt']));
console.log('statMany', await fs.statMany(['/ide-test', '/ide-test/empty.txt', '/nope']));
await fs.rename('/ide-test/empty.txt', '/ide-test/renamed.txt');
console.log('after rename', (await fs.list('/ide-test')).map((e) => e.name));
console.log('temp files', await fs.findTempFiles('/'));
console.log('space', await fs.space());
await fs.removeTree('/ide-test');
console.log('root after cleanup', (await fs.list('/')).map((e) => e.name));
await repl.exitRawRepl();
await ch.close();
