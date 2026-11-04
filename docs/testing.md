# Testing

Three layers, from fastest to most realistic.

## Unit tests (no hardware)

```bash
npm test
```

Vitest in Node with jsdom. Covers project archives and their safety limits, the MicroPython
generator, block validation, the library catalogue and install planning, distribution extraction,
`.mpy` checks, traceback parsing and explanations, translations, and the raw REPL protocol against
a simulated board (split chunks, raw-paste flow control, UTF-8 boundaries, interrupts, a lost
device).

`tests/unit/firmware.test.ts` reads every bundled UF2 and installs it on a simulated boot ROM:
the right sectors are written, the flash after the firmware (where the Pico keeps its files) is
untouched, a sector that reads back wrong is reported, and so is a Pico unplugged part way through.

## Hardware tests (a Pico on USB)

```bash
PICO_PORT=/dev/cu.usbmodem11401 npm run test:hardware
```

Runs the transport, board filesystem, library installer and generator against a real Pico from
Node (using `serialport`), without the browser. Includes running generated code for every standard
block and every Core component block. The tests create and remove their own files; picozero is
left installed in `/lib`.

No display is attached to the test Pico, so the OLED display blocks run against a stand-in for the
ssd1306 library (`DISPLAY_STUB` in `tests/fixtures/block-cases.ts`), put into `sys.modules` just
before each program. It is a real `framebuf.FrameBuffer` and is given the real `I2C` object, so the
drawing, the bus and the pins all go through the firmware; its `show()` prints how many pixels are
lit and the box around them. The library tests also install the real library and check that a
display program with nothing attached stops at the setup block with an I2C error that the IDE
explains as a wiring problem.

## End-to-end tests (Chrome and a Pico)

```bash
npm run dev                       # serves the IDE on http://localhost:5173
npm run build && npm run preview  # serves the production build on :4173 (offline tests)
PICO_PORT=/dev/cu.usbmodem11401 npx playwright test
```

Playwright drives the installed Google Chrome. Automation cannot click the browser's serial port
chooser, so `tests/e2e/serial-bridge.ts` replaces `navigator.serial` with an object that forwards
bytes to the same Pico through Node. Everything above the `SerialPort` object — the IDE's Web
Serial channel, protocol, board code and interface — is the real code. The suites cover the
acceptance scenarios AT 01–AT 18 that can be automated. Before the acceptance tests run, the
Pico's own `main.py` and `hello.py` are copied to `tests/.board-backup` and the contents of
`/backup` are recorded; afterwards the files are put back and anything the tests added is removed.
The copies stay on disk if a run is interrupted or the Pico drops off USB (the startup test calls
`machine.reset()`), and the next run puts them back before anything else (`global-setup.ts`).

### Installing MicroPython (needs PICO_FLASH=1)

```bash
PICO_PORT=/dev/cu.usbmodem11401 PICO_FLASH=1 npx playwright test tests/e2e/firmware.spec.ts
```

This reinstalls MicroPython on the test Pico (the same version it has), so it only runs when asked.
From a connected Pico it chooses **Install MicroPython**, which restarts the Pico into the boot ROM
and installs the firmware, then does it again to check that the second time needs no chooser.
`tests/e2e/usb-bridge.ts` stands in for `navigator.usb` and forwards transfers to the boot ROM
through Node's `usb` package, as the serial bridge does for serial. The Pico's own files are
checked by hash before and after.

`npx tsx tests/scripts/picoboot-probe.ts` restarts a connected Pico into the boot ROM, reads its
flash back and compares it with the bundled UF2 without writing anything, then restarts it. It is
also the quickest way to get a Pico out of BOOTSEL mode after an interrupted test.

## Manual checks still needed

| Check | Why it cannot be automated here |
| --- | --- |
| Real port chooser on each browser and OS (AT 01). Done on Windows 11 in Chrome and Edge. | Browser UI outside the page |
| Permission denied by policy on a managed browser (AT 01, DEP 04) | Needs a managed profile |
| Physical behaviour of each Core component (QUAL 02) | Needs the parts wired up and a person watching |
| OLED display blocks on a real SSD1306, 128 × 64 and 128 × 32 (QUAL 02) | Needs a display wired up and a person looking at it |
| Installing MicroPython on a Pico 2, and from a Pico held in BOOTSEL on macOS (D 09). Done on Windows 11 with an original Pico, which needs the drive. | Tested on macOS with an original Pico that was already connected |
| Saving MicroPython onto the BOOTSEL drive (D 09 fallback). Done on Windows 11 in Chrome. | The browser's save dialog is outside the page |
| Power cycle by unplugging (AT 08, AT 09). AT 08 done on Windows 11. | Tests use `machine.reset()` and closing the port instead |
| Screen reader pass (AT 12, UX 03) | Needs VoiceOver/NVDA and a person |
| Child usability evaluation (AT 17) | Needs representative children |
| Teachable Machine model with a real camera: link and downloaded files, Start and Stop camera, the label and confidence reaching a running program; the camera light going off on Stop camera, when the model's block is deleted, and when another project (or the Python copy) opens, including while the permission prompt is still open; the camera staying on with another sidebar tab open or the IDE's tab hidden, and the label going empty after a second while the tab is hidden | Needs a webcam, a trained model and a person in front of it. The stop rules are unit-tested with a stand-in camera (`teachable-camera.test.ts`); the protocol itself is in the hardware cases (a stand-in answers for the IDE). |
| Standard non-administrator user, fresh profile (AT 14). Done on Windows 11 in Chrome. | Tests use a fresh Chrome profile on an admin account |

## Quick manual check in Chrome

1. `npm run dev`, then open http://localhost:5173 in Chrome.
2. Plug in the Pico, choose **Connect**, pick the Pico in the chooser.
3. Open the project menu, choose **New project**, pick the **Blink an LED** starter and choose **Create project**.
4. Choose **Run**: the onboard LED blinks. Choose **Stop**: it stops and switches off.
