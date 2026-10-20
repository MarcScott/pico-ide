import { readFileSync } from 'node:fs';
import { WebUSB } from 'usb';
import { NodeSerialChannel } from '../hardware/node-channel';
import { ConnectionManager } from '../../src/transport/connection';
import { execQuiet } from '../../src/board/protocol';
import { Picoboot, BOOTROM_FILTERS, flashImage } from '../../src/firmware/picoboot';
import { parseUf2 } from '../../src/firmware/uf2';
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));
const usb = new WebUSB({ allowAllDevices: true });
const findBoot = async () => (await usb.getDevices()).find((d) => BOOTROM_FILTERS.some((f) => f.productId === d.productId && f.vendorId === d.vendorId));
if (!(await findBoot())) {
  const mgr = new ConnectionManager({ write: () => {} });
  await mgr.connect(() => NodeSerialChannel.open(process.env.PICO_PORT!));
  await mgr.exclusive('x', (ctx) => execQuiet(ctx.repl, "import machine\nmachine.Timer(period=300, mode=machine.Timer.ONE_SHOT, callback=lambda t: machine.bootloader())"));
  await mgr.disconnect();
  console.log('asked for bootloader');
}
let dev;
for (let i = 0; i < 50 && !(dev = await findBoot()); i++) await delay(200);
if (!dev) throw new Error('no boot rom device');
console.log('found', dev.productName, dev.serialNumber, dev.productId.toString(16));
const t0 = Date.now();
const boot = await Picoboot.open(dev as unknown as USBDevice);
console.log('opened', boot.chip);
const image = parseUf2(new Uint8Array(readFileSync('libraries/cache/RPI_PICO-20260824-v1.29.0.uf2')), 'RP2040');
if (process.argv[2] === 'flash') {
  let last = '';
  await flashImage(boot, image, (p) => { if (p.phase !== last) console.log(p.phase, Date.now() - t0, 'ms'); last = p.phase; });
  console.log('flashed in', Date.now() - t0, 'ms');
} else {
  await boot.exclusiveAccess();
  await boot.exitXip();
  let same = 0;
  for (const s of image.sectors) {
    const back = await boot.read(s.address, 4096);
    if (Buffer.compare(Buffer.from(back), Buffer.from(s.data)) === 0) same++;
  }
  console.log(`sectors identical: ${same}/${image.sectors.length} in ${Date.now() - t0} ms`);
  await boot.reboot();
  await boot.close();
  console.log('rebooted');
}
