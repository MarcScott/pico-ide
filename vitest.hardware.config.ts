/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import base from './vitest.config.ts';

// Hardware tests talk to a real Pico. Run with: PICO_PORT=/dev/cu.usbmodemXXXX npm run test:hardware
const config = base as { test: Record<string, unknown> };
export default {
  ...config,
  test: {
    ...config.test,
    include: ['tests/hardware/**/*.test.ts'],
    testTimeout: 120000,
    hookTimeout: 60000,
    fileParallelism: false,
  },
};
