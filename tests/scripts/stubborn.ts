/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { NodeSerialChannel } from '../hardware/node-channel';
import { ConnectionManager } from '../../src/transport/connection';
import { delay } from '../../src/transport/repl';
const mgr = new ConnectionManager({ write: (t, k) => process.stdout.write(`[${k}] ${JSON.stringify(t)}\n`) });
await mgr.connect(() => NodeSerialChannel.open(process.env.PICO_PORT ?? '/dev/cu.usbmodem11401'));
const code = `import time
t = time.ticks_ms()
def stubborn():
    while True:
        try:
            while True:
                if time.ticks_diff(time.ticks_ms(), t) > 7000:
                    return
                time.sleep(0.05)
        except KeyboardInterrupt:
            print('ignored Ctrl-C')
stubborn()
print('stubborn program finished by itself')
`;
const p = mgr.runProgram(code, async () => {});
await delay(500);
const s = await mgr.stop(3, 1000);
console.log('stop result', s, 'state', mgr.state.value);
console.log('outcome', await p, 'state', mgr.state.value);
await mgr.disconnect();
