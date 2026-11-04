# Architecture

The IDE is a static web app: Preact for the interface, Blockly 13.3.0 for blocks, CodeMirror 6
for Python, fflate for zip files, and a hand-written service worker for offline use. TensorFlow.js
4.22 runs Teachable Machine models; it is loaded only when a model's camera starts. The modules
follow the boundaries in the requirements so transport and package behaviour can be tested without
the interface.

```
src/
  transport/   serial channel (Web Serial), MicroPython raw REPL protocol, connection manager
  board/       board identification, pin profiles, verified filesystem operations
  packages/    catalogue, recipe extraction, install planning, .mpy checks
  firmware/    UF2 reading and the boot ROM's PICOBOOT protocol (WebUSB)
  project/     project model, local storage (IndexedDB), zip export/import, starters
  blocks/      block definitions, pin field, components, toolbox, validation, generator
  editor/      CodeMirror setup and MicroPython completions
  i18n/        translation resources (UI and blocks), locale and direction
  offline/     page side of the service worker (public/sw.js)
  teachable/   Teachable Machine models: request protocol, reading links and files, TensorFlow.js
  app/         application state and actions (connect, run, install, projects …)
  ui/          interface components and dialogs
tools/         build steps: library catalogue and firmware, assets, pseudo-locales
libraries/     reviewed library recipes and the pinned firmware list
```

## Talking to the Pico

- `WebSerialChannel` opens the port at 115200 baud, asserts DTR and runs a read loop. Unplugging
  ends the loop and reports `device-lost`.
- `RawRepl` implements MicroPython's raw REPL: Ctrl-A to enter, raw paste mode with flow control
  for sending code, framed output (`stdout \x04 stderr \x04 >`), Ctrl-C interrupts and Ctrl-D soft
  resets. Every wait has a timeout. The IDE stays in the raw REPL while connected; the console
  runs commands with `exec(compile(…, 'single'))`, which prints expression values like the normal
  REPL.
- `ConnectionManager` owns the connection. Every board operation goes through `exclusive()`, a
  queue, so REPL commands, file transfers and installs never interleave (CON 04). States:
  disconnected, connecting, ready, busy, running, error.
- Board helper code is wrapped in a function before it is sent, so it never adds names to the
  user's Python session, and replies are marked with `\x1e` so they can be separated from anything
  else a program prints.

## Installing MicroPython

- `parseUf2` (`firmware/uf2.ts`) takes the UF2 blocks for the Pico's chip and groups them into
  whole 4 KB flash sectors. Blocks for other families are skipped, such as the extra block at the
  start of RP2350 files that works around erratum RP2350-E10 for drag-and-drop installs.
- `Picoboot` (`firmware/picoboot.ts`) claims the boot ROM's vendor interface over WebUSB and sends
  PICOBOOT commands: exclusive access (which also ejects the BOOTSEL drive), exit XIP, then for each
  sector erase and write, then reads every sector back and compares it, then reboots. This is what
  picotool does. Only sectors the firmware covers are touched; MicroPython keeps its filesystem
  after the firmware in flash, so files on the Pico survive.
- `app/firmware.ts` holds the steps around it. A connected Pico is restarted into the boot ROM by
  `ConnectionManager.enterBootloader()`, which starts a one-shot timer that calls
  `machine.bootloader()` and then closes the port. The boot ROM device is found with
  `navigator.usb.getDevices()` if this site may already use it, otherwise the user picks it in the
  chooser, which needs a click. After the reboot the IDE connects again to the serial port it was
  allowed to use before, if there is one. The bundled UF2 is checked against its pinned SHA-256
  before it is written.

## Running a program

1. Soft reset (clears variables, modules and timers; does not run `main.py`).
2. Copy the project's other files to `/.pico-ide/run` (only files whose SHA-256 differs) and remove
   stale modules there.
3. Change into that folder and send the entry file through raw paste. The Pico's own `main.py` is
   never written by Run (RUN 01). Tracebacks report the entry file as `<stdin>`, which the IDE maps
   back to the file name; blocks programs map each line back to its block.
4. Stop sends Ctrl-C up to three times and reports whether the program actually ended (RUN 02).

### Requests from a running program

While a program started with Run is running, `ConnectionManager.runHeld` passes its output through
`requestRouter` (`transport/requests.ts`). A line that starts with `\x1e?` is a request: it is kept
out of the console, given to `connection.requestHandler`, and the answer is written to the
program's input as one line, through the same `RawRepl.sendInput` the console uses for `input()`.
Requests split across serial chunks are put back together; an unfinished one is shown as output
when the program ends, so nothing is hidden for good. Console commands are not listened to. The
only request so far is the Teachable Machine model's (see below and
[block-reference.md](block-reference.md#the-request-line-protocol-version-1)).

## Writing files

Files are written to `name.ide-tmp` in base64 chunks, hashed on the Pico with SHA-256, compared with
the local hash, and only then renamed over the destination (atomic on littlefs). A journal in the
browser records which files of a multi-file operation finished; leftovers and unfinished installs
are found and repaired on the next connection (FILE 02, AT 09).

## Libraries

Reviewed recipes in `libraries/recipes` name a PyPI distribution, its SHA-256 and the runtime files
to take from it. `tools/build-libraries.ts` downloads, checks and extracts them (no `setup.py` is
run, native code is refused) and writes the catalogue with a hash for every file. Bundled packages
are copied into the build for offline use; others are downloaded by the browser from PyPI on
demand and stored in IndexedDB. On the Pico, `/lib/.pico-ide-packages.json` records which files the
IDE installed, so updates and removals only touch IDE-owned files (PKG 07). Every check (board,
firmware, dependencies, conflicts, space) happens before the first write (AT 05).

## Blocks

Components (LEDs, buttons …) are Blockly variables of a component type, created with a setup block
that holds the pins. This gives rename, delete and name-clash checks for free and keeps component
settings inside the saved workspace. The generator subclasses Blockly's Python generator, keeps
Blockly's standard block generators except where MicroPython differs, and assembles the program
itself (imports, setup, helpers, functions, events, `try … finally` cleanup).

## Projects and storage

Projects live in IndexedDB and are autosaved 400 ms after each change. If storage is unavailable
the IDE keeps working in memory and says so. Export is a zip with `project.json` (format version,
board, dependencies, component settings), `blocks.json` and the Python files, including a generated
`main.py` for blocks projects so the export runs without the IDE (MODE 04). Import checks sizes,
paths and versions, and never runs code or touches the Pico.

IndexedDB belongs to one web address (scheme, host and port), so a new address or computer starts
with no projects. **Export all projects**, in the project menu and in the *Delete my data* dialog,
writes every project to one file, `pico-projects-YYYY-MM-DD.zip`:

| Entry | Contents |
| --- | --- |
| `pico-projects.json` | `format` (the all-projects format, now 1, versioned apart from each project's own format), `app`, `exportedAt`, and `file`, `name`, `mode` and `updatedAt` for each project |
| `projects/<name>.pico.zip` | Each project's export, byte for byte what **Export** makes. Names that clash, ignoring case, become `<name> (2).pico.zip` and so on. |
| `README.txt` | How to import the file, from the translation files |

The exports are compressed again inside the file. That saves little, but it hides their own
end-of-zip records, so a file that was cut short reads as damaged instead of as one of its projects.

**Import from a file…** takes several files at once. Each can be a project, a Python file or an
all-projects file, which is recognised by `pico-projects.json` at the top, or inside one folder if
it was unzipped and zipped again. An all-projects file is checked as a whole first (`BUNDLE_LIMITS`:
50 MB, 100 MB unpacked, 1000 projects, safe paths, the same expansion check as a project), and a
newer `format` refuses the whole file without changing it. Then each listed project goes through
the same checks as a single file. One that fails is skipped with its reason, and the rest are
imported. As with a single import, every project gets a new id and keeps its name, so nothing is
replaced. Projects imported together keep their *Changed* times, and the one changed most recently
opens. One message says how many were imported and why any were skipped. A single project file on
its own is imported and reported exactly as before.

## Teachable Machine models

`app/teachable.ts` holds the model part's state: the model, the camera, and the latest prediction,
as signals that `ui/TeachablePanel.tsx` draws in the Components list. `teachable/source.ts`
checks a shareable link or the downloaded files and reads them into memory before TensorFlow.js
sees them. `teachable/model.ts` runs the model; it is the only module that imports TensorFlow.js, and
it is loaded with `import()` the first time a camera starts, so TensorFlow.js is a separate file
that is not loaded when the IDE opens. It tries the WebGL backend and falls back to the CPU. The
camera starts only when the creator chooses **Start camera**, and stops on **Stop camera**, when
the camera is unplugged, when the model's setup block leaves the generated program (deleted or
disabled, so the Components list no longer shows it), or when another project opens, the Python
copy included. A start that is still waiting for the model or for the camera permission prompt
gives up if any of these happens meanwhile (`cameraRun`), and switches off a camera allowed too
late. The camera keeps running while another sidebar tab is open, so the program can still read
the model; its `<video>` then stays in the page in a hidden holder, because a video taken out of
the page stops. Only Blocks projects have a Components list, so a Python project cannot start the
camera.
`answerProgramRequest` answers the program from the latest prediction, and says in the console,
once per run, why the label is empty if the camera is off or has not looked for a second.

## Offline

`vite build` writes `offline-manifest.json` listing every file with its SHA-256. `public/sw.js`
caches nothing until the user prepares offline use; it then downloads into a new cache, verifies
every file and switches atomically. Navigation and asset requests are served from the active cache
first. The page controls updates.

## Ellie-Dee

`src/app/ellie.ts` hears program output through `ConsoleModel.onOutput` while a program is running,
and follows the connection state and the end of each run. From those it keeps two signals, her mood
and her speech bubble, which `src/ui/EllieDee.tsx` draws at the end of the console. The console stays
the record and the only part announced to screen readers. See [ellie-dee.md](ellie-dee.md).

## Translation and direction

All interface text is in `src/i18n/locales/<lang>.json`; block text in `src/i18n/blocks/<lang>.json`
(merged into `Blockly.Msg`). Keys are stable; missing keys fall back to English. Layout uses CSS
logical properties. The interface direction and the Blocks direction can be set separately for
RTL testing; code editors, the console and code samples are always left to right. Generated code
and saved projects never depend on the interface language.
