# Block reference (DEV 01)

Every custom block, the MicroPython it generates, its inputs, defaults, ranges and units, and how
values shown to children are converted for picozero 0.6.1 (and, for the OLED display, for
micropython-ssd1306 0.3). Standard Blockly blocks (Logic, Loops, Math, Text, Lists, Variables,
Functions, Colour) generate Blockly's Python, with the MicroPython fixes listed at the end.

The toolbox follows Detect → Decide → Do (D 11). Decide shows Logic's blocks and holds Loops,
Variables, Math, Text, Lists and Colour; Functions comes after Do. Blockly's "print" is in Do and
its prompt block is in Detect, under "On the computer", and they take the Do and Detect colours.
The prompt block reads like Scratch's: "ask *question* and wait for *text* / *a number*". Its
field and input keep Blockly's names (`TYPE`, `TEXT`), so it saves as before. It generates
`input(question)`, wrapped in `float()` for a number (see "MicroPython compatibility of standard
blocks").

All generated programs share one layout: imports, component setup (once per component, before use),
variables, helpers, functions, event handlers, then the "when the program starts" stack inside
`try … finally`. A helper that a setup line uses, such as the Teachable Machine model's class, comes
just before the component setup instead. Imports from one module share a line
(`from time import sleep, ticks_diff, ticks_ms`). The `finally` switches outputs off, waits 50 ms when PWM outputs are used (see
"Stopping and cleanup") and releases every component.

Pins are chosen from a dropdown that shows both numbers, for example **GP15 · pin 20**: the GP
number is what MicroPython uses, the pin number is the physical header position.

## Suggested pins

The Add dialog suggests a free pin for each connection, from the component's `preferred` list in
`src/blocks/components.ts`. Where a [Skill Bricks](https://raspberrypifoundation.github.io/skills-bricks/)
card shows the part, the card's pin comes first. Children copy a card's picture exactly, so a
suggestion that differs from the card gives them a program that drives nothing. Every card has a
pin of its own, so parts copied from several cards onto one board do not clash. If the card's pin
is already used, the dialog moves down the list. A setup block offered in Detect or Do for a
component that has lost its own takes the first pin in each list.

| Part | Card pin on the Pico |
| --- | --- |
| Button | GP10 |
| Switch | GP6 (toggle switch), then GP8 (tilt switch) |
| Digital input | GP18 (line sensor) |
| Motion sensor (AM312 or HC-SR501 PIR) | GP16 |
| Potentiometer | GP26 |
| Light sensor (LDR) | GP27 |
| Distance sensor | trigger GP20, echo GP21 |
| LED | GP11 |
| RGB LED | red GP3, green GP4, blue GP5 |
| Buzzer, speaker | GP9 (the cards share it; a project with both gets another pin for the second) |
| Servo | GP7 |

Parts without a card (digital and PWM outputs, OLED display) keep their own suggestions.

## Program structure

| Block | Category | Generates | Notes |
| --- | --- | --- | --- |
| when the program starts | (always on the workspace) | the main stack | Exactly one; cannot be deleted. Blocks not joined to it, a function or an event are disabled and reported (BLK 07). |
| repeat forever | Loops | `while True:` | Nothing can be attached below it. |
| wait *seconds* | Loops | `sleep(s)` | Number, default 1, seconds. Negative values become 0 (`max(0, s)`). Blocks the program; events still run. |
| wait until *condition* | Loops | `while not cond: sleep(0.01)` | Boolean. Checks 100 times a second; events still run. |

## Detect

| Block | picozero | Inputs and output | Conversion and notes |
| --- | --- | --- | --- |
| button *name* on pin *P* | `Button(P)` | GP pin (any header pin) | Internal pull-up, 20 ms debounce. The button goes across the breadboard's centre gap, with the pin and GND wires on the two legs on one side of the gap. |
| *button* is pressed / released | `.is_pressed` / `.is_released` | → Boolean | |
| when *button* is pressed / released | `.when_pressed` / `.when_released` = handler | statement input | Handler runs via `micropython.schedule` between other statements. The program keeps running after the start stack so events can fire (BLK 08). One action with nothing to fill in (turn on or off, toggle, a servo preset, stop, or one of your own functions without inputs) is linked directly, as in picozero's examples: `button.when_pressed = led.on`. Anything else becomes a function, `def button_pressed():`. |
| switch *name* on pin *P* | `Switch(P)` | GP pin | Pull-up, 20 ms debounce. A toggle switch has its middle leg (COM) on the pin and one side leg on GND; a tilt switch has one leg on each, either way round. |
| *switch* is closed / open | `.is_closed` / `.is_open` | → Boolean | |
| when *switch* is closed / opened | `.when_closed` / `.when_opened` | statement input | As button events. |
| motion sensor *name* on pin *P* | `MotionSensor(P)` | GP pin | A PIR sensor: the small AM312 (VCC from 3V3) or the bigger HC-SR501 (VCC from VBUS, 5 V). Both give a 3.3 V output, so no divider is needed. Pull-down, 1 s debounce (picozero's defaults). OUT stays high for a while after movement: about 2 s on the AM312, set by a dial on the HC-SR501. Both need about a minute to settle after power-up. |
| *sensor* detects motion / no motion | `.motion_detected` / `.motion_not_detected` | → Boolean | |
| when *sensor* detects motion / no motion | `.when_motion` / `.when_no_motion` | statement input | As button events. A change less than 1 s after the last one runs no handler. |
| digital input *name* on pin *P* (connects to 3V3 / GND) | `DigitalInputDevice(P, pull_up=False/True)` | GP pin, wiring choice | "connects to 3V3" = pull-down, active high; "connects to GND" = pull-up, active low. |
| *input* is active / inactive | `.is_active` / `.is_inactive` | → Boolean | |
| when *input* becomes active / inactive | `.when_activated` / `.when_deactivated` | statement input | As button events. |
| potentiometer *name* on pin *P* | `Potentiometer(P)` | GP26, GP27 or GP28 only (ADC) | Other pins are refused in the dialog and reported if typed into a project. |
| *dial* percent / value 0 to 1 / voltage | `round(d.value * 100)` / `d.value` / `d.voltage` | → Number | percent: 0–100 integer; value: 0.0–1.0; voltage: 0–3.3 V (`value * 3.3`). |
| light sensor *name* on pin *P* | `AnalogInputDevice(P)` | GP26, GP27 or GP28 only (ADC) | An LDR from 3V3 to the pin, and 10 kΩ from the pin to AGND, as on the LDR card. picozero 0.6.1 has no light sensor class, so this is its general analogue input, as the card uses. Other pins are refused in the dialog and reported if typed into a project. |
| *sensor* light level % | `round(s.value * 100)` | → Number | 0 in the dark to 100 in bright light, a whole number like the dial's percent. `value` (0–1) and `voltage` are there in Python. |
| chip temperature °C | `round(pico_temp_sensor.temp, 1)` | → Number, °C | Temperature of the RP2040/RP2350 die, not the room; labelled "chip temperature" (DEV 03). One decimal place. |
| distance sensor *name* trigger *T* echo *E* up to *M* cm | `DistanceSensor(echo=E, trigger=T, max_distance=M/100)` | two GP pins; M: 2–400, default 100 cm | cm in the block → metres for picozero. Readings beyond M are reported as M. The IDE suggests only the HC-SR04P, as on the card: VCC on 3V3(OUT), and Echo straight to the pin, with no resistors. |
| *sensor* distance cm | helper `distance_cm(sensor)` | → Number or `None` | `sensor.distance * 100`, one decimal place. **No echo gives `None`, never 0** (DEV 02). |
| *sensor* got a reading | helper `got_reading(sensor)` | → Boolean | True if the last distance measurement worked. Use after measuring. If a `None` reaches arithmetic, the console explains it as a missing reading. |

## Detect: Teachable Machine model (on the computer)

A [Teachable Machine](https://teachablemachine.withgoogle.com/) image model runs in the IDE, in the
browser, with the computer's camera. Nothing is wired to the Pico. While the IDE runs the program,
the Pico asks the IDE what the model sees, so the rule that acts on it (for example *if label =
thumbs up and confidence > 80 then …*) is written in the creator's own Decide blocks.

| Block | Generates | Inputs and output | Conversion and notes |
| --- | --- | --- | --- |
| Teachable Machine model *name* link *L* | `model = TeachableMachine()`, with the `TeachableMachine` class, `import select`, `import sys` and `from time import ticks_diff, ticks_ms` | L: the shareable link from Teachable Machine's **Export Model → Upload my model**, or empty | The link is only used by the IDE, to download the model; it is not in the generated code. With an empty link, the creator loads the files from **Download my model** in the Components list (see below). One model per project: the IDE runs one camera. No pins, nothing to switch off or release. |
| *model* label | `model.label()` | → Text | The most likely class, spelled as in Teachable Machine (which may include spaces). `''` (empty) when there is no prediction: no model loaded, camera off, the last prediction more than a second old (for example the IDE's tab is hidden), or no IDE at all. A real label is never empty. |
| *model* confidence % | `model.confidence()` | → Number | How sure the model is about that label, a whole number from 0 to 100 (TensorFlow.js's score × 100, rounded). 0 when there is no prediction. |

There is no "when *model* sees *label*" event block. picozero's events come from pin interrupts;
for the model, a timer would have to talk over USB while the main program might be doing the same,
and the two could take each other's answers. An *if* inside *repeat forever* does the same job.

**Reading together.** A *label* followed by a *confidence* (or the other way round) share one
answer, so *label = thumbs up and confidence > 80* never mixes two predictions. Otherwise each
reading asks again, at most 10 times a second (every 100 ms), and always when the last answer is
over a second old. The age is counted from when the answer came, or from when the wait for it
gave up, so a slow answer, or none, does not split the pair.

**Without the IDE** (after *Install to run on power up*, or with another serial program), each
question waits a second for an answer that never comes, then gives `''` and 0, and the program
carries on. A program that reads the model in a loop therefore runs about once a second. The
*Install to run on power up* dialog says so when the program uses a model.

### The request line protocol (version 1)

Programs started with **Run** can ask the IDE for something by printing one line that starts with
the record separator `\x1e` and `?`. The IDE keeps those lines out of the console (RUN 06) and
writes its answer to the program's standard input as one line ending in `\n`. The program reads it
with `sys.stdin.readline()`, which does not echo it, so the answer is not shown either. Console
commands typed while no program runs are not listened to. A request the IDE does not know is shown
in the console as `?name …`. Code: `src/transport/requests.ts`, `src/teachable/protocol.ts`.

| Direction | Line | Notes |
| --- | --- | --- |
| Pico → IDE | `\x1e?tm <n>` | `<n>` numbers the program's questions, 1, 2, 3 … |
| IDE → Pico | `<n> <confidence> <label>\n` | `<confidence>` 0–100, whole. `<label>` is the rest of the line and may contain spaces; control characters in it are replaced by spaces, so a label can never end the line early or send Ctrl-C. No prediction: `<n> 0 ` (empty label). |

The program reads lines until it gets the answer for its own `<n>`, waiting at most a second.
Answers to earlier questions that arrive late (for example while the browser was busy loading the
model) are skipped, so a slow moment cannot leave the program reading old answers.

**Typed console text.** The console sends a typed line ending in `\r`, and MicroPython's
`sys.stdin` turns every `\r` into `\n`, so the line reaches the program as a line of its own.
The program skips it like any other line that is not its answer. So text typed in the console is
lost if the program reads the model before an *ask* block (`input()`) reads that text.

**Blocks projects only.** The camera, and the model's controls, are in the Components list, which
only Blocks projects have. *Create Python copy* keeps the class, so the code can be read, but in
the Python copy (or any Python project) the camera cannot start: every reading is `''` and 0, and
the console says why once per run. Opening another project, the Python copy included, stops the
camera.

### Loading the model

The setup in the Components list shows where the model comes from, **Start camera** / **Stop
camera**, **Load model files…**, the camera picture (mirrored, as Teachable Machine shows it), what
the model sees now, and every label with its score, so creators can copy a label exactly into a
text block.

| Source | How | Network | Kept |
| --- | --- | --- | --- |
| Shareable link | Pasted into the setup block or the Add dialog. Only `https://teachablemachine.withgoogle.com/models/<id>/` is accepted (with or without `https://`, or ending in `model.json` or `metadata.json`). The IDE fetches `model.json`, `metadata.json` and the weights file that `model.json` names, all inside that folder, without cookies or a referrer. Teachable Machine redirects them to `storage.googleapis.com`. | Needed, each time the camera is first started in a visit | The link is saved with the project; the model is downloaded again in a new visit |
| Downloaded files | **Load model files…**: the zip from **Download my model**, or `model.json`, `metadata.json` and the weights file chosen together | None | This visit only; not saved in the project or the browser |

Before TensorFlow.js sees anything, the files are checked: `model.json` must be a TensorFlow.js
layers model, `metadata.json` must have labels (pose and audio models are refused by their package
name), and the model may be at most 30 MB, checked from the zip's directory before it is unpacked
(QUAL 04). A Teachable Machine image model is about 2 MB.

Each camera picture is prepared as `@teachablemachine/image` 0.8.5 prepares it: the middle square,
scaled to the model's size (224 unless `metadata.json` says otherwise), mirrored, and pixel values
from 0–255 turned into −1 to 1 by dividing by 127 and taking away 1. The model looks 10 times a
second. Pictures are drawn into a canvas in the page and never saved or sent.

## Do

| Block | picozero | Inputs | Conversion and notes |
| --- | --- | --- | --- |
| turn onboard LED on / off | `pico_led.on()` / `.off()` | | No setup needed. Works on Pico and Pico W (`Pin("LED")`). |
| toggle onboard LED | `pico_led.toggle()` | | |
| blink onboard LED *n* times, on *a* s, off *b* s | `pico_led.blink(on_time=a, off_time=b, n=n, wait=True)` | n default 3; a, b default 0.5 s | Waits until finished. n below 1 becomes 1 (picozero would blink forever for 0). |
| onboard LED is on | `pico_led.is_active` | → Boolean | |
| LED *name* on pin *P* | `LED(P)` (a `PWMLED`) | GP pin | Uses a PWM channel. Wire pin → 220 Ω → long leg, short leg → GND, as on the LED card. A bigger resistor, such as 330 Ω, also works. |
| RGB LED *name* red *R* green *G* blue *B* | `RGBLED(red=R, green=G, blue=B)` | three GP pins | Common cathode (longest leg to GND), 220 Ω (or bigger) on each colour leg. Three PWM channels. |
| buzzer *name* on pin *P* active / passive | `Buzzer(P)` / `PWMBuzzer(P)` | GP pin, kind | Active: on/off only. Passive: volume control (PWM). |
| speaker *name* on pin *P* | `Speaker(P)` | GP pin | PWM. Wire pin → 220 Ω → red (+) lead, black lead → GND, as on the speaker card. A passive buzzer works too, wired with no resistor, as on the passive buzzer card. |
| servo *name* on pin *P* | `Servo(P)` | GP pin | 1–2 ms pulses at 50 Hz. Every servo: signal to the pin, brown or black to GND. A small servo such as an SG90 (a 9 g micro servo) takes its red wire from VBUS (pin 40). A bigger servo, or more than one, needs its own 4×AA NiMH pack (4.8 V): red to the pack's +, the pack's − joined to the Pico's GND, and the pack's + kept off the Pico. If the Pico disconnects while the servo moves, the USB port cannot supply enough current; the wiring note suggests another port or a powered USB hub, then a battery pack if it still disconnects, and says to ask for help if unsure. |
| digital output *name* on pin *P* | `DigitalOutputDevice(P)` | GP pin | Relay modules, driver inputs. |
| PWM output *name* on pin *P* | `PWMOutputDevice(P)` | GP pin | 100 Hz PWM, for example motor speed through a driver board. |
| turn *x* on / off | `x.on()` / `x.off()` | LED, RGB LED, buzzer, digital or PWM output | RGB LED "on" is white. |
| toggle *x* | `x.toggle()` | same | |
| *x* is on | `x.is_active` | → Boolean | |
| blink *x* *n* times, on *a* s, off *b* s | `x.blink(on_time=a, off_time=b, n=n, wait=True)` | LED, digital or PWM output | Waits until finished; n ≥ 1. |
| keep blinking *x* on *a* s, off *b* s | `x.blink(on_time=a, off_time=b)` | LED, digital or PWM output | Runs in the background (timer); the next block runs at once. "turn on/off" stops it. |
| set *LED* brightness to *p* % | `led.brightness = p / 100` | p: 0–100, default 50 | % → 0.0–1.0. Literal values are converted when generating (50 → `0.5`); expressions use `max(0, min(100, p)) / 100`. |
| keep fading *x* in *a* s, out *b* s | `x.pulse(fade_in_time=a, fade_out_time=b)` | LED or PWM output; default 1 s | Background. |
| set *RGB* colour to *c* brightness *p* % | `rgb.value = rgb_value(c, p)` | Colour; p 0–100 | Helper turns `'#rrggbb'` and % into three 0–1 levels: `int(hex, 16) / 255 * p / 100`. |
| beep *buzzer* *n* times, on *a* s, off *b* s | `b.beep(on_time=a, off_time=b, n=n, wait=True)` | buzzer | Waits until finished. |
| set *buzzer* volume to *p* % | `b.volume = p / 100` | passive buzzer only | An active buzzer here is reported as an error before Run. |
| play note *N* on *speaker* for *s* s volume *v* % | `spk.play('n', s, volume=v/100)` | note C4–C6 (with sharps), s default 0.5, v default 50 | Waits until finished. Note names are not translated. |
| play *f* Hz on *speaker* for *s* s volume *v* % | `spk.play(f, s, volume=v/100)` | f default 440 | picozero treats 1–128 as MIDI note numbers, so frequencies are kept at 131 Hz or more (`max(131, f)`); lower literals are flagged. |
| stop sound on *speaker* | `spk.off()` | | |
| move *servo* to minimum / middle / maximum | `.min()` / `.mid()` / `.max()` | | |
| move *servo* to *p* % | `servo.value = p / 100` | p 0–100, default 50 | 0 % = minimum (1 ms), 100 % = maximum (2 ms). |
| release *servo* | `servo.off()` | | Stops the pulses so it can be turned by hand. |
| set *output* power to *p* % | `out.value = p / 100` | p 0–100 | |

## Do: OLED display (micropython-ssd1306 0.3)

These blocks drive an SSD1306 OLED display, 128 × 64 or 128 × 32 pixels, on I2C. They use the
micropython-ssd1306 library, not picozero: a program with a display records
`micropython-ssd1306 0.3` as a dependency, and Run offers to install it, as it does for picozero
(PKG 05, PKG 06). The library's `SSD1306_I2C` class is a MicroPython `framebuf.FrameBuffer`:
drawing changes a picture in the Pico's memory, and `show()` sends the picture over I2C.
**Every block that changes the picture calls `show()` itself**, so children never need an
"update the display" block. Each `show()` sends 1 KB for 128 × 64, about 25 ms at MicroPython's
default 400 kHz, so a loop that draws with *n* blocks runs at most about 40 ÷ *n* times a second.

Units and ranges for every display block:

- **Positions**: x counts pixels from the left edge (0 to 127), y from the top edge (0 to 63, or 0
  to 31 on 128 × 32). Anything outside is clipped, not an error.
- **Whole pixels**: framebuf refuses decimals, so typed decimals are dropped when the code is made
  (10.7 → `10`) and worked-out values are wrapped in `int()`.
- **Text**: MicroPython's built-in 8 × 8 font. A line is 8 pixels high and 16 characters wide: 8
  lines on 128 × 64, 4 on 128 × 32. The font only has printable ASCII (space to `~`). Anything else
  is drawn as a checkerboard, one per byte, so an accented letter shows as two and an emoji as four.

| Block | Generates | Inputs | Conversion and notes |
| --- | --- | --- | --- |
| OLED display *name* SDA *S* SCL *C* size *W×H* address *A* | `SSD1306_I2C(W, H, I2C(bus, sda=Pin(S), scl=Pin(C)), addr=A)`, with `from machine import I2C, Pin` and `from ssd1306 import SSD1306_I2C` | SDA: an SDA pin; SCL: an SCL pin; size 128×64 (default) or 128×32; address 0x3C (default) or 0x3D | The bus follows from the pins, as on the RP2040 and RP2350: GP0/1, 4/5, 8/9, 12/13, 16/17, 20/21 and GP28 are I2C0; GP2/3, 6/7, 10/11, 14/15, 18/19, GP22 and GP26/27 are I2C1. Even GP numbers are SDA and odd ones SCL; any SDA pin works with any SCL pin on the same bus. Pin dropdowns list only suitable pins and show the bus, for example **GP0 · pin 1 · I2C0**. The Add dialog picks a free neighbouring pair: GP0 (pin 1) and GP1 (pin 2) first. A label of 0x78 or 0x7A on the back of a display means 0x3C or 0x3D. Setting up talks to the display straight away, so a missing display stops the program on this block (see "Errors" below). |
| show *value* on *display* line *n* | helper `show_text(display, value, n)` | value: anything (text, a number, a reading), default `'Hello!'`; n: 1–8 (1–4 on 128 × 32), default 1 | Clears line *n*'s 8-pixel band (`fill_rect(0, (n − 1) × 8, width, 8, 0)`), writes `str(value)` at x 0 with `text()`, then `show()`. Numbers look as `print()` shows them. More than 16 characters are cut off at the right edge. |
| show big number *v* on *display* | helper `show_big_number(display, v)`, with `import framebuf` | Number, default 42 | Clears the display and draws the number in the middle, as big as it fits. Decimals are rounded to 2 places. The helper writes the number in the 8 × 8 font into a small `FrameBuffer` and copies each pixel as a square of *size* pixels, size = min(width ÷ (8 × characters), height ÷ 8). On 128 × 64: 1–2 characters at 8 times, 3 at 5, 4 at 4, 5 at 3, 6–8 at 2, 9–16 at 1. On 128 × 32: 1–4 characters at 4 times, 5 at 3, 6–8 at 2. |
| clear *display* | `d.fill(0)`, `d.show()` | | Blank display. |
| draw pixel at x *x* y *y* on *display* | `d.pixel(x, y, 1)`, `d.show()` | x, y: pixels; default the middle | |
| draw line from x *x1* y *y1* to x *x2* y *y2* on *display* | `d.line(x1, y1, x2, y2, 1)`, `d.show()` | pixels; default corner to corner | Both ends are drawn. |
| draw outline / filled rectangle at x *x* y *y* width *w* height *h* on *display* | `d.rect(x, y, w, h, 1)` / `d.fill_rect(x, y, w, h, 1)`, `d.show()` | x, y: top left corner; w, h: pixels, 1 or more; default half the display, in the middle | |
| draw outline / filled circle at x *x* y *y* radius *r* on *display* | `d.ellipse(x, y, r, r, 1)` / `d.ellipse(x, y, r, r, 1, True)`, `d.show()` | x, y: centre; r: pixels, 0 or more; default a quarter of the display's height | framebuf has no circle, so the block draws an ellipse with equal radii. `ellipse` needs MicroPython 1.20 or later (the IDE pins 1.29.0; the library itself works from 1.19). A worked-out radius is stored first (`radius = int(…)`) so it is only worked out once, and a random radius still gives a circle. Radius 0 is one pixel. |

Display programs keep running after the start stack, like programs with lights, so the picture
stays until Stop. Stop clears the display (see "Stopping and cleanup").

### Errors

With no display, the wrong address, or loose wires, the setup block (or the next `show()`) fails
inside the library with `OSError: [Errno 5] EIO`: the display did not answer. `[Errno 110]
ETIMEDOUT` means something holds the bus low, for example SDA or SCL wired to GND. When an `OSError`
5, 19 or 110 comes from inside `ssd1306.py`, the console shows the original error with the
explanation "The Pico could not reach the OLED display. Check its wiring: GND to GND, VCC to
3V3(OUT), and SDA and SCL to the pins your program uses. If the wiring is right, the display may
use the other address: try 0x3D instead of 0x3C." The error's line leads back to the block. Other
`OSError`s keep their general explanations.

### Hardware example

Wiring for a 4-pin 128 × 64 I2C module. The order of the pins differs between makers, so follow the
labels on the display:

| Display | Pico |
| --- | --- |
| GND | GND (pin 3) |
| VCC or VDD | 3V3(OUT) (pin 36) |
| SCL | GP1 (pin 2) |
| SDA | GP0 (pin 1) |

Blocks: *OLED display display1 SDA GP0 SCL GP1 size 128×64 address 0x3C*; then under *when the
program starts*: *show "Hello, Pico!" on display1 line 1*, *draw outline rectangle at x 0 y 16
width 128 height 48 on display1*, *draw filled circle at x 64 y 40 radius 16 on display1*, *wait 2
seconds*, *show big number (chip temperature °C) on display1*. The text, a frame with a disc in
it, and then the chip temperature in large digits should appear. The program part of the
generated Python (helpers left out):

```python
from picozero import pico_temp_sensor
from machine import I2C, Pin
from ssd1306 import SSD1306_I2C
from time import sleep
import framebuf

# Components
display1 = SSD1306_I2C(128, 64, I2C(0, sda=Pin(0), scl=Pin(1)), addr=0x3C)

# Program
try:
    show_text(display1, 'Hello, Pico!', 1)
    display1.rect(0, 16, 128, 48, 1)
    display1.show()
    display1.ellipse(64, 40, 16, 16, 1, True)
    display1.show()
    sleep(2)
    show_big_number(display1, round(pico_temp_sensor.temp, 1))
    # Keep running so events and components keep working until Stop.
    while True:
        sleep(1)
finally:
    # Switch components off when the program ends or is stopped.
    clear_display(display1)
```

The generated code for every display block was run on a Pico against a stand-in display (a real
`framebuf.FrameBuffer` given the real `I2C` object), and the library's missing-display error was
checked with nothing attached; see `DISPLAY_CASES` in `tests/fixtures/block-cases.ts`. Checking
the picture on a real display is still to do (`compatibility-matrix.md`).

## Validation before Run (BLK 03, BLK 05, BLK 07, AT 11)

Errors stop Run; warnings are shown on the block and in the Problems list but allow Run.

| Check | Severity |
| --- | --- |
| Pin not on the selected board's header | error |
| Dial or light sensor on a non-ADC pin | error |
| Two components on one pin, or one component using a pin twice | error |
| Two PWM components on pins that share a PWM channel (for example GP0 and GP16 are both channel 0A) | error |
| A component set up twice | error |
| A block uses a component that has no setup block | error |
| Volume block on an active buzzer | error |
| Display SDA or SCL on a pin that cannot do that job (only possible in a changed project file: the dropdowns list suitable pins only) | error |
| Display SDA and SCL on different I2C buses | error |
| Two displays on one I2C bus with different pins (a bus drives one pair of pins at a time) | error |
| More than one Teachable Machine model (the IDE runs one camera, and the questions do not say which model) | error |
| A model link that is not a Teachable Machine model link | warning |
| Blocks not joined to the start block, a function or an event (disabled) | warning |
| Empty input that would silently become 0, False or None | warning |
| More than one handler for the same event | warning |
| Percentages outside 0–100, negative times, counts below 1, frequencies below 131 Hz, distance limit outside 2–400 cm | warning |
| Display text with characters the font does not have (shown as checkerboards), typed text longer than 16 characters, a line the display does not have, a typed point off the display, a rectangle narrower or lower than 1 pixel, a negative radius | warning |

## Stopping and cleanup (RUN 05)

When a program ends or Stop interrupts it, the generated `finally` block:

1. switches outputs off (`off()`; servos stop pulsing; displays are cleared by a `clear_display()`
   helper that ignores I2C errors, so a display that has stopped answering cannot keep the other
   components on),
2. waits 50 ms if any PWM output is used — the RP2040 only applies a new PWM duty at the end of the
   current period, and releasing the pin first can leave it stuck high (found in hardware testing),
3. releases every component (`close()`), and switches the onboard LED off.

Programs that use outputs or events keep running after the start stack (a `while True: sleep(1)`
loop is added) so lights stay as set and events can fire, until Stop. If Stop arrives while the
program is still importing picozero (about a second after Run), the cleanup has not started yet;
the console says so instead of claiming components were switched off.

The IDE cannot guarantee that hardware stops if the tab is closed or the USB cable is pulled; the
Stop-failed dialog and Help say so.

## MicroPython compatibility of standard blocks (BLK 09)

Generated code for every standard block was run on a Pico (MicroPython 1.29.0); see
`tests/fixtures/block-cases.ts`. These needed MicroPython-specific generators:

| Block | Blockly's Python | Problem on MicroPython | Generated instead |
| --- | --- | --- | --- |
| change case → Title Case | `s.title()` | `str.title` does not exist | small `title_case()` helper |
| reverse text | `s[::-1]` | strings cannot be sliced with a step | `''.join(reversed(s))` |
| ask *question* and wait | `text_prompt(q)`, a helper that tries `raw_input()` then `input()` | works, but there is no `raw_input`, so the helper is only noise for children reading the code | `input(q)`, or `float(input(q))` for a number |
| change *x* by, average, median, is prime | `from numbers import Number` | no `numbers` module | `Number = (int, float)` (works with `isinstance`) |
