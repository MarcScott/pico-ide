/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Completion data for MicroPython on RP2040/RP2350 and picozero (PY 03).
// Only names that exist on the Pico's firmware are offered; desktop-only
// Python modules are deliberately absent.

import type { Completion } from '@codemirror/autocomplete';

const fn = (names: string, detail = ''): Completion[] =>
  names.split(/\s+/).filter(Boolean).map((label) => ({ label, type: 'function', detail }));
const cls = (names: string, detail = ''): Completion[] =>
  names.split(/\s+/).filter(Boolean).map((label) => ({ label, type: 'class', detail }));
const val = (names: string, detail = ''): Completion[] =>
  names.split(/\s+/).filter(Boolean).map((label) => ({ label, type: 'constant', detail }));
const mod = (names: string): Completion[] =>
  names.split(/\s+/).filter(Boolean).map((label) => ({ label, type: 'namespace', detail: 'module' }));

const KEYWORDS: Completion[] = (
  'and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield'
)
  .split(' ')
  .map((label) => ({ label, type: 'keyword' }));

const BUILTINS = [
  ...fn(
    'abs all any bin bool bytearray bytes callable chr dict dir divmod enumerate eval exec filter float getattr globals hasattr hash hex id input int isinstance issubclass iter len list locals map max memoryview min next oct open ord pow print range repr reversed round set setattr sorted str sum super tuple type zip',
    'builtin',
  ),
  ...val('True False None', 'constant'),
  ...cls('Exception KeyboardInterrupt OSError ValueError TypeError IndexError KeyError NameError RuntimeError ZeroDivisionError ImportError MemoryError StopIteration', 'exception'),
];

const MODULES = mod(
  'machine time os sys math random gc micropython rp2 json binascii hashlib struct collections select framebuf neopixel onewire ds18x20 dht array io re errno asyncio picozero',
);

const PICOZERO = [
  ...cls(
    'LED DigitalLED PWMLED RGBLED Buzzer PWMBuzzer Speaker Servo Motor Robot Stepper DigitalOutputDevice PWMOutputDevice Button Switch DigitalInputDevice MotionSensor TouchSensor AnalogInputDevice Potentiometer Pot TemperatureSensor DistanceSensor',
    'picozero',
  ),
  ...val('pico_led pico_temp_sensor', 'picozero'),
  ...fn('pinout', 'picozero'),
];

export const MICROPYTHON_GLOBALS: Completion[] = [...KEYWORDS, ...BUILTINS, ...MODULES, ...PICOZERO];

export const MICROPYTHON_MEMBERS: Record<string, Completion[]> = {
  machine: [
    ...cls('Pin PWM ADC I2C SoftI2C SPI SoftSPI UART Timer RTC WDT', 'machine'),
    ...fn('freq reset soft_reset unique_id idle lightsleep deepsleep bootloader disable_irq enable_irq time_pulse_us reset_cause', 'machine'),
  ],
  Pin: [...val('IN OUT OPEN_DRAIN PULL_UP PULL_DOWN IRQ_RISING IRQ_FALLING', 'Pin'), ...fn('value on off toggle irq init', 'Pin')],
  time: fn('sleep sleep_ms sleep_us ticks_ms ticks_us ticks_cpu ticks_diff ticks_add time time_ns localtime gmtime mktime', 'time'),
  math: [
    ...val('pi e inf nan', 'math'),
    ...fn('sqrt pow exp log log10 log2 sin cos tan asin acos atan atan2 ceil floor fabs fmod trunc degrees radians isfinite isinf isnan copysign frexp ldexp modf factorial', 'math'),
  ],
  random: fn('random randint randrange choice uniform seed getrandbits', 'random'),
  os: fn('listdir ilistdir mkdir rmdir remove rename stat statvfs getcwd chdir uname urandom sync', 'os'),
  sys: [...val('path modules implementation platform version version_info byteorder maxsize stdin stdout stderr argv', 'sys'), ...fn('exit print_exception', 'sys')],
  gc: fn('collect mem_free mem_alloc enable disable isenabled threshold', 'gc'),
  micropython: fn('const schedule mem_info qstr_info stack_use alloc_emergency_exception_buf kbd_intr opt_level heap_lock heap_unlock', 'micropython'),
  rp2: [...cls('PIO StateMachine Flash DMA', 'rp2'), ...fn('asm_pio bootsel_button', 'rp2')],
  json: fn('dumps loads dump load', 'json'),
  picozero: PICOZERO,
  pico_led: [...fn('on off toggle blink close', 'pico_led'), ...val('value is_active is_lit', 'pico_led')],
  pico_temp_sensor: val('temp voltage value conversion', 'pico_temp_sensor'),
};
