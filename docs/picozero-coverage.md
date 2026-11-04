# picozero 0.6.1 coverage (DEV 04)

Every public picozero class and operation, and how the IDE exposes it.

- **Block**: available as a block (name in *italics*).
- **Python**: works in Python projects and Python copies; no block.
- **Extended**: planned for the Extended milestone (D 03).
- **Not exposed**: deliberately not offered to beginners (still usable in Python).

The library is pinned to 0.6.1 (SHA-256 `90882e1f…3a02` for the wheel). Upgrading picozero means
adding a new reviewed recipe and re-running `tests/hardware` and this checklist; existing block
behaviour must not change silently (the block set is versioned, see `BLOCKSET_VERSION`).

| Class | Operation | Status | Notes |
| --- | --- | --- | --- |
| `pico_led` | `on`, `off` | Block | *turn onboard LED on/off* |
| | `toggle` | Block | *toggle onboard LED* |
| | `blink(on_time, off_time, n, wait=True)` | Block | *blink onboard LED n times* |
| | `is_active` / `is_lit` | Block | *onboard LED is on* |
| | `blink(…, wait=False)` (background) | Python | |
| `LED` / `PWMLED` | constructor `LED(pin)` | Block | *LED … on pin …* (PWM) |
| | `on`, `off`, `toggle`, `is_active` | Block | *turn on/off*, *toggle*, *is on* |
| | `blink(on_time, off_time, n, wait=True)` | Block | *blink … n times* |
| | `blink(on_time, off_time)` background | Block | *keep blinking* |
| | `brightness` / `value` | Block | *set brightness to %* |
| | `pulse(fade_in_time, fade_out_time)` | Block | *keep fading* |
| | `blink(fade_in_time=…)`, `fps`, `freq`, `active_high`, `initial_value` | Python | |
| | `on(value, t, wait)` timed on | Python | |
| `DigitalLED`, `LED(pwm=False)` | all | Python | The block LED is always PWM; a digital LED is the same wiring. |
| `RGBLED` | constructor | Block | *RGB LED … red … green … blue …* |
| | `value` with brightness | Block | *set colour to … brightness %* |
| | `on`, `off`, `toggle`, `is_active` | Block | |
| | `color` / `colour` (0–255 tuple), `red`, `green`, `blue` | Python | The block takes a Colour value instead. |
| | `invert`, `blink(colors…)`, `pulse(colors…)`, `cycle` | Python | |
| | `active_high=False` (common anode), `pwm=False` | Python | |
| `Buzzer` | constructor | Block | *buzzer … active* |
| | `on`, `off`, `toggle`, `is_active` | Block | |
| | `beep(on_time, off_time, n, wait=True)` | Block | *beep … n times* |
| | `beep` in the background | Python | |
| `PWMBuzzer` | constructor | Block | *buzzer … passive* |
| | `volume` / `value` | Block | *set volume to %* |
| | `on`, `off`, `beep`, `freq` | Block (on/off, beep) / Python (`freq`) | |
| `Speaker` | constructor | Block | *speaker … on pin …* |
| | `play(note, duration, volume)` | Block | *play note …* (C4–C6) |
| | `play(frequency, duration, volume)` | Block | *play … Hz* (131 Hz and up; lower numbers are MIDI notes in picozero) |
| | `off` | Block | *stop sound* |
| | `play(list of notes)`, `play(midi)`, `n`, `wait=False`, `beep`, `volume`, `freq` | Python | |
| | `value` getter | Not exposed | Raises `TypeError` in 0.6.1 (`tuple()` called with two arguments). |
| `Servo` | constructor | Block | *servo … on pin …* |
| | `min`, `mid`, `max` | Block | *move to minimum/middle/maximum* |
| | `value` (0–1) | Block | *move to %* |
| | `off` | Block | *release* |
| | pulse widths, `frame_width`, `initial_value` | Python | |
| `DigitalOutputDevice` | constructor, `on`, `off`, `toggle`, `is_active`, `blink` | Block | *digital output* blocks |
| | `on(t=…)`, `active_high`, `initial_value` | Python | |
| `PWMOutputDevice` | constructor, `value`, `on`, `off`, `pulse` | Block | *PWM output*, *set power to %*, *keep fading* |
| | `freq`, `duty_factor`, `blink` with fades | Python | |
| `Button` | constructor | Block | *button … on pin …* |
| | `is_pressed`, `is_released` | Block | |
| | `when_pressed`, `when_released` | Block | *when … is pressed/released* |
| | `pull_up=False`, `bounce_time`, `value` | Python | |
| `Switch` | constructor, `is_closed`, `is_open`, `when_closed`, `when_opened` | Block | |
| `DigitalInputDevice` | constructor (`pull_up`), `is_active`, `is_inactive`, `when_activated`, `when_deactivated` | Block | *digital input* blocks |
| | `active_state`, `bounce_time`, `value` | Python | |
| `Potentiometer` / `Pot` | constructor (ADC pins) | Block | *potentiometer …* |
| | `value`, `voltage`, percent | Block | *dial value/voltage/percent* |
| | `threshold`, `is_active` | Python | |
| `AnalogInputDevice` | constructor (ADC pins) | Block | *light sensor …* (picozero has no light sensor class) |
| | `value` as a percent | Block | *light level %* |
| | `value`, `voltage`, `threshold`, `is_active`, `active_state` | Python | |
| `pico_temp_sensor` | `temp` | Block | *chip temperature °C* (rounded to 0.1) |
| | `voltage`, `value` | Python | |
| `DistanceSensor` | constructor (`echo`, `trigger`, `max_distance`) | Block | *distance sensor …* (max in cm) |
| | `distance` | Block | *distance cm* (`None` when there is no echo) |
| | validity of the last reading | Block | *got a reading* (IDE helper) |
| | `value` (0–1), `max_distance` | Python | |
| `MotionSensor` | constructor | Block | *motion sensor … on pin …* (pull-down, 1 s debounce) |
| | `motion_detected`, `motion_not_detected` | Block | *detects motion / no motion* |
| | `when_motion`, `when_no_motion` | Block | *when … detects motion / no motion* |
| | `pull_up`, `bounce_time`, `value` | Python | |
| `TouchSensor` | all | Extended | Same shape as Button; blocks planned. |
| `TemperatureSensor` / `TempSensor` / `Thermistor` | all | Extended | Needs a configured conversion (DEV 02); Python until then. |
| `Motor` | all | Extended | Needs a motor driver; Python until then. |
| `Robot` | all | Extended | |
| `Stepper` | all | Extended | |
| `pinout()` | | Python | The IDE shows its own diagram. |
| `PWMChannelAlreadyInUse` | exception | Explained | The IDE reports PWM channel clashes before Run, and explains the exception if it happens in Python. |
| `EventFailedScheduleQueueFull` | exception | Explained | Console explanation suggests shorter event handlers. |

## OLED display (micropython-ssd1306 0.3, not picozero)

picozero has no display class, so the Do blocks for SSD1306 OLED displays use the
micropython-ssd1306 0.3 library (see `block-reference.md`). Its coverage, kept in the same way:

| Class | Operation | Status | Notes |
| --- | --- | --- | --- |
| `SSD1306_I2C` | constructor (width, height, I2C, address) | Block | *OLED display … SDA … SCL … size … address …* (128 × 64 or 128 × 32; 0x3C or 0x3D) |
| | `text` | Block | *show … on … line …* and *show big number …*, through two small helpers |
| | `fill`, `pixel`, `line`, `rect`, `fill_rect`, `ellipse` | Block | *clear*, *draw pixel*, *draw line*, *draw outline/filled rectangle*, *draw outline/filled circle* |
| | `show` | Block | Called by every block that changes the picture; no block of its own |
| | `hline`, `vline`, `poly`, `scroll`, `blit`, reading `pixel`, drawing in black (colour 0) | Python | framebuf methods |
| | `contrast`, `invert`, `poweroff`, `poweron`, `external_vcc` | Python | |
| `SSD1306_SPI` | all | Python | Needs five signal pins; the blocks use I2C only. |

## Teachable Machine model (runs in the IDE, not picozero)

A Teachable Machine image model runs in the browser with the computer's camera, not on the Pico.
The Detect blocks add a small `TeachableMachine` class to the program, which asks the IDE for the
latest prediction (see `block-reference.md`, "Detect: Teachable Machine model"). Its coverage:

| Class | Operation | Status | Notes |
| --- | --- | --- | --- |
| `TeachableMachine` | constructor | Block | *Teachable Machine model … link …*. The link is used by the IDE only and is not in the code. One model per project. |
| | `label()` | Block | *model label* |
| | `confidence()` | Block | *model confidence %* |
| | the request line protocol (`\x1e?tm <n>`) | Python | The IDE answers any program it runs, but with a prediction only in a Blocks project with the camera on; see "Blocks projects only" in `block-reference.md`. |

## Verified on hardware

On a Raspberry Pi Pico (RP2040) with MicroPython 1.29.0 and picozero 0.6.1, the generated code for
every Core block above was run with nothing attached to the pins (see `COMPONENT_CASES` in
`tests/fixtures/block-cases.ts`). The motion and light sensor cases there were first run on
3 November 2026. This proves the picozero calls work on the firmware; it does not
check the physical effect (light, sound, movement), which needs the components wired up — see
`compatibility-matrix.md`.
