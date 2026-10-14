/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// Starter projects (UX 04). Each lists the hardware and libraries it needs.
// Names and descriptions are translation keys; code and block identifiers
// are not translated.

import type { EditorMode, ProjectFile, Dependency } from './model';

export interface Starter {
  id: string;
  nameKey: string;
  descriptionKey: string;
  mode: EditorMode;
  /** Translation keys for each piece of hardware needed. */
  hardwareKeys: string[];
  dependencies: Dependency[];
  blocks?: unknown;
  files?: ProjectFile[];
}

const PICOZERO: Dependency[] = [{ name: 'picozero', version: '0.6.1' }];
const num = (n: number) => ({ shadow: { type: 'math_number', fields: { NUM: n } } });

export const STARTERS: Starter[] = [
  {
    id: 'blink',
    nameKey: 'starter.blink.name',
    descriptionKey: 'starter.blink.description',
    mode: 'blocks',
    hardwareKeys: ['hardware.pico'],
    dependencies: PICOZERO,
    blocks: {
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: 'pico_start',
            x: 40,
            y: 40,
            inputs: {
              DO: {
                block: {
                  type: 'pico_forever',
                  inputs: {
                    DO: {
                      block: {
                        type: 'pico_onboard_led',
                        fields: { STATE: 'on' },
                        next: {
                          block: {
                            type: 'pico_wait',
                            inputs: { SECONDS: num(0.5) },
                            next: {
                              block: {
                                type: 'pico_onboard_led',
                                fields: { STATE: 'off' },
                                next: { block: { type: 'pico_wait', inputs: { SECONDS: num(0.5) } } },
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    },
  },
  {
    id: 'button-led',
    nameKey: 'starter.buttonLed.name',
    descriptionKey: 'starter.buttonLed.description',
    mode: 'blocks',
    hardwareKeys: ['hardware.pico', 'hardware.breadboard', 'hardware.button', 'hardware.led', 'hardware.resistor330', 'hardware.wires'],
    dependencies: PICOZERO,
    blocks: {
      variables: [
        { name: 'led', id: 'starter-led', type: 'pico_led' },
        { name: 'button', id: 'starter-button', type: 'pico_button' },
      ],
      blocks: {
        languageVersion: 0,
        blocks: [
          { type: 'pico_setup_led', x: 40, y: 30, fields: { COMPONENT: { id: 'starter-led' }, PIN: '15' } },
          { type: 'pico_setup_button', x: 40, y: 80, fields: { COMPONENT: { id: 'starter-button' }, PIN: '14' } },
          {
            type: 'pico_start',
            x: 40,
            y: 150,
            inputs: {
              DO: {
                block: {
                  type: 'pico_forever',
                  inputs: {
                    DO: {
                      block: {
                        type: 'controls_if',
                        extraState: { hasElse: true },
                        inputs: {
                          IF0: {
                            block: {
                              type: 'pico_button_is',
                              fields: { COMPONENT: { id: 'starter-button' }, STATE: 'pressed' },
                            },
                          },
                          DO0: {
                            block: { type: 'pico_output_onoff', fields: { COMPONENT: { id: 'starter-led' }, STATE: 'on' } },
                          },
                          ELSE: {
                            block: { type: 'pico_output_onoff', fields: { COMPONENT: { id: 'starter-led' }, STATE: 'off' } },
                          },
                        },
                        next: { block: { type: 'pico_wait', inputs: { SECONDS: num(0.05) } } },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    },
  },
  {
    id: 'dial-brightness',
    nameKey: 'starter.dial.name',
    descriptionKey: 'starter.dial.description',
    mode: 'blocks',
    hardwareKeys: ['hardware.pico', 'hardware.breadboard', 'hardware.potentiometer', 'hardware.led', 'hardware.resistor330', 'hardware.wires'],
    dependencies: PICOZERO,
    blocks: {
      variables: [
        { name: 'dial', id: 'starter-dial', type: 'pico_pot' },
        { name: 'led', id: 'starter-led', type: 'pico_led' },
      ],
      blocks: {
        languageVersion: 0,
        blocks: [
          { type: 'pico_setup_pot', x: 40, y: 30, fields: { COMPONENT: { id: 'starter-dial' }, PIN: '26' } },
          { type: 'pico_setup_led', x: 40, y: 80, fields: { COMPONENT: { id: 'starter-led' }, PIN: '15' } },
          {
            type: 'pico_start',
            x: 40,
            y: 150,
            inputs: {
              DO: {
                block: {
                  type: 'pico_forever',
                  inputs: {
                    DO: {
                      block: {
                        type: 'pico_led_brightness',
                        fields: { COMPONENT: { id: 'starter-led' } },
                        inputs: {
                          LEVEL: {
                            shadow: { type: 'math_number', fields: { NUM: 50 } },
                            block: { type: 'pico_pot_read', fields: { COMPONENT: { id: 'starter-dial' }, UNIT: 'percent' } },
                          },
                        },
                        next: {
                          block: {
                            type: 'text_print',
                            inputs: {
                              TEXT: { block: { type: 'pico_pot_read', fields: { COMPONENT: { id: 'starter-dial' }, UNIT: 'percent' } } },
                            },
                            next: { block: { type: 'pico_wait', inputs: { SECONDS: num(0.2) } } },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    },
  },
  {
    id: 'temperature',
    nameKey: 'starter.temperature.name',
    descriptionKey: 'starter.temperature.description',
    mode: 'blocks',
    hardwareKeys: ['hardware.pico'],
    dependencies: PICOZERO,
    blocks: {
      blocks: {
        languageVersion: 0,
        blocks: [
          {
            type: 'pico_start',
            x: 40,
            y: 40,
            inputs: {
              DO: {
                block: {
                  type: 'pico_forever',
                  inputs: {
                    DO: {
                      block: {
                        type: 'text_print',
                        inputs: {
                          TEXT: {
                            block: {
                              type: 'text_join',
                              extraState: { itemCount: 3 },
                              inputs: {
                                ADD0: { block: { type: 'text', fields: { TEXT: 'Chip temperature: ' } } },
                                ADD1: { block: { type: 'pico_chip_temp' } },
                                ADD2: { block: { type: 'text', fields: { TEXT: ' °C' } } },
                              },
                            },
                          },
                        },
                        next: { block: { type: 'pico_wait', inputs: { SECONDS: num(1) } } },
                      },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    },
  },
  {
    id: 'python-blink',
    nameKey: 'starter.pythonBlink.name',
    descriptionKey: 'starter.pythonBlink.description',
    mode: 'python',
    hardwareKeys: ['hardware.pico'],
    dependencies: PICOZERO,
    files: [
      {
        path: 'main.py',
        content: `from picozero import pico_led
from time import sleep

# Blink the LED on the Pico forever. Press Stop to end.
while True:
    pico_led.on()
    sleep(0.5)
    pico_led.off()
    sleep(0.5)
`,
      },
    ],
  },
  {
    id: 'python-modules',
    nameKey: 'starter.pythonModules.name',
    descriptionKey: 'starter.pythonModules.description',
    mode: 'python',
    hardwareKeys: ['hardware.pico'],
    dependencies: PICOZERO,
    files: [
      {
        path: 'main.py',
        content: `from time import sleep
import readings

# readings.py is a second file in this project. The IDE copies it to the
# Pico when you press Run, so main.py can import it.
for i in range(5):
    print('Reading', i + 1, 'is', readings.chip_temperature(), 'C')
    sleep(1)

print('Average of the last readings:', readings.average())
`,
      },
      {
        path: 'readings.py',
        content: `from picozero import pico_temp_sensor

history = []

def chip_temperature():
    """Read the chip temperature in degrees Celsius and remember it."""
    value = round(pico_temp_sensor.temp, 1)
    history.append(value)
    return value

def average():
    """Average of the readings so far."""
    return round(sum(history) / len(history), 1)
`,
      },
    ],
  },
];
