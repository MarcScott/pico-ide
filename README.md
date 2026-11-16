# Pico Web IDE

A browser IDE for children to program a Raspberry Pi Pico in MicroPython, with Blocks or Python.
It connects over USB with Web Serial, installs approved libraries (such as picozero) onto the Pico,
runs and stops programs, manages files on the Pico, and works fully offline once prepared. There
are no accounts or logins, and nothing needs installing.

Built from the [requirements](docs/requirements.md) (Draft 0.2). What is done, and how it was verified, is in
[docs/requirements-traceability.md](docs/requirements-traceability.md).

## Using it

```bash
npm install
npm run dev      # http://localhost:5173
```

`npm run dev`, `npm run build` and the test scripts first run `npm run assets`. The first time,
this downloads the pinned libraries and MicroPython firmware and checks their hashes, so it needs an
internet connection; after that it uses the copies in `libraries/cache`.

Open it in Google Chrome or Microsoft Edge, plug in a Pico running MicroPython, choose **Connect**
and pick the Pico, then **Run**. To put MicroPython on a new Pico, or update it: **More options →
Install MicroPython**. The IDE installs it over WebUSB.

## Building for hosting

```bash
npm run build    # copies assets, builds the library catalogue and firmware, then dist/
npm run preview  # serves dist/ on http://localhost:4173
```

`dist/` is a static site; host it on any HTTPS server. See [docs/deployment.md](docs/deployment.md)
for headers and the browser and device policies schools may need.

A public trial copy is built from `main` by GitHub Actions and published at
https://raspberrypilearning.github.io/pico-ide/. Projects saved there stay at that address; to
move them, see [Moving to a new address](docs/deployment.md#moving-to-a-new-address).

`npm run assets` downloads the pinned PyPI distributions and MicroPython UF2 files (cached in
`libraries/cache`), checks every SHA-256, and writes `public/libraries` and `public/firmware`.

## Tests

```bash
npm test                                                     # unit tests
PICO_PORT=/dev/cu.usbmodem11401 npm run test:hardware        # needs a Pico
PICO_PORT=/dev/cu.usbmodem11401 npx playwright test          # Chrome + Pico; needs dev and preview servers
npm run typecheck
```

Details, and the checks that still need a person, are in [docs/testing.md](docs/testing.md).

## Adding things

- **A library**: add a reviewed recipe to `libraries/recipes/` (distribution URL, SHA-256, files
  to take, licence, boards, minimum firmware, example), run `npm run assets`, test it on hardware
  and record the result in the recipe's `tested` list.
- **A language**: copy `src/i18n/locales/en.json` and `src/i18n/blocks/en.json` to the new
  locale, translate the values (keys stay the same), and add it to `LOCALES` in
  `src/i18n/index.ts`. `npm run locales` regenerates the two test locales.
- **A block**: define it in `src/blocks/definitions.ts`, add its text to
  `src/i18n/blocks/en.json`, its generator to `src/blocks/generator.ts`, a hardware case to
  `tests/fixtures/block-cases.ts`, and update `docs/block-reference.md` and
  `docs/picozero-coverage.md`.

## Documentation

- [Requirements](docs/requirements.md) (Draft 0.2)
- [Requirements traceability](docs/requirements-traceability.md)
- [Architecture](docs/architecture.md)
- [Ellie-Dee](docs/ellie-dee.md), the LED character beside the console
- [Block reference](docs/block-reference.md) (DEV 01)
- [picozero coverage](docs/picozero-coverage.md) (DEV 04)
- [Compatibility matrix](docs/compatibility-matrix.md) (QUAL 02)
- [Deployment and prerequisites](docs/deployment.md) (DEP 01–04)
- [Testing](docs/testing.md)

## Licence

Copyright 2026 Raspberry Pi Foundation. Licensed under the Apache License 2.0, the same licence as
Blockly; see [LICENSE](LICENSE). Each source file carries the same `@license` header as Blockly's
own files. The licences of the
bundled npm packages, libraries and MicroPython firmware are collected into `public/licenses.json`
at build time and shown in the IDE under **More options → About and licences** (QUAL 06).

## Pinned versions

MicroPython 1.29.0, picozero 0.6.1, micropython-ssd1306 0.3, Blockly 13.3.0 (from
RaspberryPiFoundation/blockly), CodeMirror 6, Preact 11, Vite 8, TensorFlow.js 4.22.0 (for
Teachable Machine models). Exact versions are in
`package.json`, `libraries/recipes/*.json` and `libraries/firmware.json`.
