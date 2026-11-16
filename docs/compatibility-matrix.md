# Compatibility matrix (QUAL 02)

Only combinations listed as **Tested** have passed the checks below. Everything else is expected
to work but has not been verified and must not be advertised as supported yet.

Last run: 13 October 2026 on macOS, 28 October 2026 on Windows (see `windows-testing.md`).

## Pinned versions

| Component | Version | Source |
| --- | --- | --- |
| MicroPython firmware | 1.29.0 (2026-08-24) | micropython.org, UF2 hashes in `libraries/firmware.json` |
| picozero | 0.6.1 | PyPI wheel, SHA-256 `90882e1f87e2b349e88a93f4de13b0141ab243a8058e2c4a6fae5d3e287c3a02` |
| micropython-ssd1306 | 0.3 | PyPI sdist, SHA-256 `d00cae1ff680e6ae504e258e700f002874b0d924b1a604253b6ea63144b58289` |
| micropython-mcp9808 (online only) | 0.2.1 | PyPI wheel, SHA-256 `e60d3d3e1076ed96f52f8a60d117cbf253969c83031807a9112e4d797efa8f97` |
| Blockly | 13.3.0 | npm `blockly` (RaspberryPiFoundation/blockly, tag `blockly-v13.3.0`) |
| @blockly/field-colour | 13.3.0 | npm |
| CodeMirror | 6 (see `package.json`) | npm |

## Boards

| Board | Firmware | Status | What was checked |
| --- | --- | --- | --- |
| Raspberry Pi Pico (RP2040) | 1.29.0 | **Tested** | Everything in "Checks" below |
| Raspberry Pi Pico W | 1.29.0 | Not tested | Same header as Pico; onboard LED uses `Pin("LED")`, which picozero handles. Firmware bundled. |
| Raspberry Pi Pico 2 (RP2350) | 1.29.0 | Not tested | Same header. Firmware linked online. Needs separate validation (requirements). |
| Raspberry Pi Pico 2 W | 1.29.0 | Not tested | As above. |

## Browsers and operating systems

| Browser | OS | Status | Notes |
| --- | --- | --- | --- |
| Google Chrome 155 | macOS (Apple silicon) | **Tested** (see note) | All automated suites. |
| Google Chrome 156 | Windows 11 (x64) | **Tested** (see note) | All automated suites and manual checks W 01 to W 15. W 13 and W 14 pass with the fixes in [#21](https://github.com/raspberrypilearning/pico-ide/pull/21) and [#22](https://github.com/raspberrypilearning/pico-ide/pull/22). |
| Microsoft Edge 156 | Windows 11 (x64) | **Tested** | Manual checks W 01 to W 05. |
| Microsoft Edge | macOS | Not tested | Same Chromium Web Serial implementation. |
| Google Chrome | Linux | Not tested | |
| Chrome | ChromeOS | Not tested | Web Serial is available on ChromeOS; managed devices may block it by policy. |
| Firefox, Safari | any | Not supported | No Web Serial. The IDE says so and explains what to use. |

Note: automated browser tests replace only the browser's port chooser (which automation cannot
click) with a bridge to the same Pico; everything above the `SerialPort` object is the real IDE.
The chooser itself still needs a manual check on each browser (see `testing.md`).

## Checks on the tested combination

| Area | Result |
| --- | --- |
| Connect, identify firmware and board profile | Pass |
| Raw REPL, raw paste, streamed output, `input()`, Ctrl-C | Pass |
| Stop of a normal loop; stop of a program that ignores KeyboardInterrupt (timeout and recovery) | Pass |
| Restart runtime (soft reset) | Pass |
| File transfer with SHA-256 verification (83 KB in 2.4 s), read back, rename, delete, folders | Pass |
| Unplug during a library install; reconnect; repair | Pass (unplug simulated by closing the port) |
| Install to run on power up with backup; program runs after a hardware reset without the IDE | Pass |
| picozero 0.6.1 install, example (onboard LED, chip temperature) | Pass |
| micropython-ssd1306 0.3 install and import | Pass; the example needs an SSD1306 display (not attached) |
| Incompatible package rejected before any change | Pass |
| Generated code for every standard Blockly block | Pass (73 programs) |
| Generated code for every Core component block, nothing attached | Pass (9 programs) |
| Generated code for the motion sensor and light sensor blocks, nothing attached, 3 November 2026 | Pass (2 programs) |
| Generated code for the Teachable Machine model blocks, with a stand-in answering for the IDE, and with nothing answering | Not run yet (2 programs added) |
| Generated code for every OLED display block, on a stand-in display (real `framebuf` drawing, real `I2C` bus and pins), 14 October 2026 | Pass (2 programs) |
| Display blocks with micropython-ssd1306 and no display: stops at the setup block with an I2C `OSError`, explained as a wiring problem, 14 October 2026 | Pass |
| Event program keeps running; Stop switches outputs off | Pass |
| Offline: prepare, reopen without network, program the Pico, install bundled libraries | Pass |

## Core components on real hardware

These need the parts wired up and someone to watch them. Not yet done:

| Component | Wiring in the IDE help | Physical check |
| --- | --- | --- |
| Button, switch, digital input | yes | not yet |
| Potentiometer | yes | not yet |
| PIR motion sensor (AM312 on 3V3, HC-SR501 on VBUS) | yes | not yet |
| Light sensor (LDR with a 10 kΩ resistor) | yes | not yet |
| HC-SR04P distance sensor (on 3V3, no resistors) | yes | not yet |
| LED, RGB LED | yes | not yet |
| Active and passive buzzer, speaker | yes | not yet |
| Servo (a small one, such as an SG90, on VBUS; a bigger one on its own 4×AA NiMH pack) | yes | not yet |
| Digital and PWM outputs (with driver boards) | yes | not yet |
| SSD1306 OLED display, I2C (micropython-ssd1306) | yes | not yet |
| Onboard LED, chip temperature | built in | **done** |
| Teachable Machine model (computer camera, no wiring) | yes | not yet |
