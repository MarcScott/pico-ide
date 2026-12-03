# Requirements traceability

Status of every requirement in the [requirements](requirements.md) (Draft 0.2) for this first build.

| Status | Meaning |
| --- | --- |
| **Done** | Implemented and verified by an automated test or on the Pico |
| **Done†** | Implemented; verification needs a manual step (listed) |
| **Partial** | Some of it is missing (listed) |
| **Later** | A later delivery phase, not built |
| **Open** | A decision the requirements leave to the product owner |

Test locations: `tests/unit` (U), `tests/hardware` (H, real Pico from Node), `tests/e2e` (E, Chrome
driving the real IDE against the Pico). See `testing.md`.

## Product requirements and decisions

| Item | Status | Evidence |
| --- | --- | --- |
| Browser IDE, Web Serial, MicroPython + PyPI libraries, RPF Blockly with picozero blocks, Detect/Do | Done | Whole app; E all suites |
| D 01 Audience, translatable, RTL-ready | Done | L10N rows |
| D 02 Pico first, Pico W with testing | Done (Pico) / Partial (Pico W untested) | `compatibility-matrix.md` |
| D 03 Core components first | Done | `picozero-coverage.md` |
| D 04 Beginner blocks + full Python | Done | Python mode, Python copy |
| D 05 Preview + Create Python copy, no reverse conversion | Done | E AT 06/07 |
| D 06 Curated PyPI, one more package | Done | micropython-ssd1306 chosen |
| D 07 No accounts | Done | No auth code anywhere |
| D 08 Offline | Done | E offline.spec |
| D 09 Install firmware from the browser | Done | **Install MicroPython** writes the bundled UF2 (all four boards) through the boot ROM's PICOBOOT interface over WebUSB, checks every sector by reading it back, restarts the Pico and connects again. A connected Pico is restarted into BOOTSEL mode with `machine.bootloader()`, so no button is needed. Only the sectors the firmware covers are written, so files on the Pico are kept. Fallbacks: save the UF2 straight onto the BOOTSEL drive, or copy it by hand. U firmware (simulated boot ROM); E firmware.spec (`PICO_FLASH=1`): two installs on a real Pico, files unchanged. Not yet tried: Windows, a Pico 2, the drive fallback in real Chrome. |
| D 10 Hosted first | Done (build) | `deployment.md`; not yet deployed |
| D 11 Detect → Decide → Do categories | Done | Agreed 2026-10-20; see BLK 01. |

## Offline and deployment

| ID | Status | Evidence / notes |
| --- | --- | --- |
| ACCESS 01 | Done | No accounts, login or sign-in in any code path. |
| OFF 01 | Done | Explicit *Prepare for offline use*; "Ready" only after every file's SHA-256 is verified; reopen and connect offline (E offline "prepare, go offline…"). Installing as an app is optional (web manifest present, never required). |
| OFF 02 | Done | Blockly media, blocks, generators, styles, translations, help, starters, libraries and firmware are served locally; system fonts; no CDN, API, licence check or analytics. |
| OFF 03 | Done | Status bar and Offline dialog show app status; each library shows *Works offline / Saved for offline use / Needs internet*. Missing packages do not block other work. |
| OFF 04 | Done | New versions download into a separate cache and switch only after verification (E "interrupted update…"); no update while running or busy; storage errors, cleared data and incomplete copies reported with advice (E "missing offline files…"); persistent storage requested. |
| DEP 01 | Done† | Static HTTPS-ready build with the full offline workflow. Public trial on GitHub Pages (`raspberrypilearning.github.io/pico-ide`); the final host and address are not chosen yet. |
| DEP 02 | Later | Notes in `deployment.md`. |
| DEP 03 | Later | Launch-method assessment in `deployment.md` (file:// is not a secure context; a localhost launcher needs a prototype). |
| DEP 04 | Partial | Prerequisites and policies documented in `deployment.md`; the IDE explains blocked serial access. Not yet tested as a standard non-administrator user. |

## Connection and program execution

| ID | Status | Evidence / notes |
| --- | --- | --- |
| CON 01 | Done | Connect/Disconnect, browser chooser, states disconnected/connecting/ready/busy/running/error; HTTPS or localhost. E hardware.spec, ui.spec. |
| CON 02 | Done | Identifies MicroPython via `sys.implementation` and `os.uname` (H `fs-smoke`, connect), shows firmware, infers the board profile, asks to confirm when uncertain or different. USB IDs only pre-filter the chooser (setting to show all ports). |
| CON 03 | Done | Actionable messages for permission/policy, missing firmware, unsupported browser, insecure context, busy port, timeouts and unplugging; project untouched (E AT 01, AT 09; U repl "not MicroPython"). |
| CON 04 | Done | Single operation queue; the lock is held from file copy to program end; controls disabled while busy. |
| RUN 01 | Done | Runs the entry file through raw paste with project modules copied to `/.pico-ide/run`; progress, output, exceptions; never writes `main.py` (E AT 08 checks the hash, E AT 19). |
| RUN 02 | Done | Separate Stop and *Restart MicroPython*; Stop reports whether the board stopped; timeout → recovery dialog (E AT 10, H stubborn). |
| RUN 03 | Done† | *Run on power up* chooses a project saved on the Pico, or nothing. `/main.py` becomes a short launcher that changes into the project's folder and runs its entry file, as Run does; the IDE reads it back to show which project runs. A `main.py` the IDE did not make is named before it is replaced or deleted, with a backup option. Libraries the chosen project needs are checked first. Runs after a hardware reset without the IDE (U pico, E AT 08, E AT 19). |
| RUN 04 | Done | Nothing runs on connect or reconnect; repairs are offered, never automatic. |
| RUN 05 | Done | Generated `finally` switches outputs off (with a PWM settling delay found on hardware) and releases components; verified LED pin low after Stop (H event program, E AT 10). Help and the Stop-failed dialog say closing the tab or losing USB cannot guarantee hardware stops. |
| RUN 06 | Done | Console runs REPL commands when idle and answers `input()` while running; protocol traffic never shown (E console, input tests). |

## Python editor and project files

| ID | Status | Evidence / notes |
| --- | --- | --- |
| PY 01 | Done | CodeMirror: highlighting, indentation, line numbers, undo/redo, search and replace, several files, named start file. |
| PY 02 | Done | Traceback links go to the file and line (E AT 02); plain-language explanations including missing modules and memory, always with the original message (U errors). |
| PY 03 | Partial (Should) | Completions for MicroPython 1.29 modules and picozero only; no per-function reference text yet. |
| FILE 01 | Done | Separate Pico panel: list, view, new file, new folder, upload, download, rename, delete (E files.spec). |
| FILE 02 | Done | Consequences spelled out before overwrite/delete (special warnings for `main.py`, `boot.py`, `lib`); unrelated files never touched; every write verified by SHA-256; interrupted transfers listed with completed and pending files and repaired (E AT 09). |
| FILE 03 | Done | *Save to Pico* writes the export's files (project.json with the project's id, compact blocks.json, Python files, generated `main.py`) to `/projects/<name>`. Names: letters in any language, numbers, spaces, `-` and `_`, up to 40 characters; names differing only in capitals count as the same. Saving again updates the folder and removes only files from its last save; a new name moves the folder, so a project has one folder per Pico; another project's name needs *Replace* (backup on by default); a folder the IDE did not make is refused. Writes are hash-checked and journalled. Status bar: saved, changed since saved, or newer on the Pico, read from the Pico itself when connected (U pico, E AT 19). |
| FILE 04 | Done | *Open from Pico* reads project.json and the files it lists (not files a program saved there), checks them as an import, and opens the project with its id, so saving it again updates the same folder. If this browser already has that project, asks: open the browser's, open the Pico's as a copy, or replace (U pico, E AT 19). |
| PROJ 01 | Done | Create, rename, duplicate, export, import; export contains Python files, blocks state, component settings, board, dependency versions, format/block/generator versions (U archive). *Export all projects* writes every project's export to one file with its own versioned manifest, to move projects to another web address or computer. Import takes that file, or several project files at once, and reports in one message how many were imported and which were skipped and why (U archive, E projects.spec). |
| PROJ 02 | Done | Autosave within ~0.5 s; restored after reload; save status and storage failures shown; explains that browser data can be cleared and offers export (E AT 06, performance). |
| PROJ 03 | Done | Import never runs code, installs or touches the Pico; validates the zip; newer formats and unknown blocks are refused with a message and the file is unchanged (U archive, U blocks). |
| PROJ 04 | Done | Offline: both editors, save and export, Web Serial, Run/Stop, console, Pico files, saving on the Pico to run on power up, bundled libraries (E offline). |

## Blocks

| ID | Status | Evidence / notes |
| --- | --- | --- |
| BLK 01 | Done | Changed 2026-10-20 (D 11). Detect, Decide and Do at the top, joined by a line between their circles; Decide is open and shows Logic's blocks, with Loops, Variables, Math, Text, Lists and Colour inside it; Functions after a divider. Ask is in Detect and print in Do, each block in one category only. Stable `toolboxitemid`s; labels from resources (U toolbox; E ui BLK 01, including the keyboard). |
| BLK 02 | Done | Blockly 13 drag and drop, zoom, pan, duplicate, delete, undo/redo, comments; positions and settings saved. |
| BLK 03 | Done | Typed Boolean/Number/String/Colour inputs; default shadows; units in labels; tooltips on every block (U i18n); empty-input warnings (U blocks). |
| BLK 04 | Done | Add a component from Detect/Do or the Components panel; names checked; pins chosen; reused through dropdowns; initialised once before use (U blocks). |
| BLK 05 | Done | Board-profile pins only; GP number and physical pin shown; ADC-only for dials; display SDA and SCL only on suitable pins of one I2C bus; pin, PWM-channel and I2C-bus clashes are errors (U blocks, E AT 11). |
| BLK 06 | Done | Readable picozero code; helpers small, visible in the preview and included in exports. |
| BLK 07 | Done | Single undeletable start block; functions and events separate; loose stacks disabled and reported. |
| BLK 08 | Done | Waits in Loops, events in Detect; blocking vs background explained in tooltips, Help and `block-reference.md`; event programs stay alive (H event program). |
| BLK 09 | Done | Generated code for every standard block run on the Pico (H 73 programs); incompatible generators replaced. |
| BLK 10 | Done (Should) | Runtime errors select the block; preview highlights the selected block's lines (U blocks line map). |

## Components

| ID | Status | Evidence / notes |
| --- | --- | --- |
| DEV 01 | Done | `block-reference.md`. |
| DEV 02 | Done | Distance gives `None` (not 0) with a *got a reading* block; verified on hardware with nothing attached (H). External temperature blocks are Extended. |
| DEV 03 | Done | To-scale board diagram for each profile (chip, wireless module, BOOTSEL, LED) with GP and physical numbers and colour-coded pin labels; a Pinout guide in the toolbar marks the project's pins (E DEV 03); wiring notes (resistors, driver boards, servo power); "chip temperature" label. |
| DEV 04 | Done | `picozero-coverage.md`; picozero pinned; block set versioned. |
| Core coverage | Done† | All Core blocks run on the Pico (H component cases); physical behaviour with real parts still to check (`compatibility-matrix.md`). |
| Extended coverage | Partial | Motion sensor blocks added and run on the Pico (H component cases). Touch sensor, external temperature, motors, robot and stepper are later. |

## Blocks and Python

| ID | Status | Evidence |
| --- | --- | --- |
| MODE 01 | Done | Blocks are authoritative; preview read-only. |
| MODE 02 | Done | *Create Python copy* (E AT 07). Once a copy exists the button opens it instead of making another. If the blocks have changed since, the copy's `main.py` is updated to match them first (E modes.spec). |
| MODE 03 | Done | Python projects with several modules; the original blocks project reopens unchanged (E AT 07). The header shows *Blocks* and *Python* for a blocks project and its copy, to move between them in one click. Updating a copy whose code was changed asks first, and *Open it without updating* keeps the Python edits (E modes.spec). |
| MODE 04 | Done | Export includes the generated `main.py`; installs run without the browser (E AT 08). |

## Libraries

| ID | Status | Evidence / notes |
| --- | --- | --- |
| PKG 01 | Done | Searchable catalogue with name, description, version, source, licence, boards, firmware, dependencies and Pico status. |
| PKG 02 | Done | picozero 0.6.1 and micropython-ssd1306 0.3 (installed and imported on the Pico; its display example needs an SSD1306). The display also has Do blocks (setup, text on a line, big number, clear, pixel, line, rectangle, circle); programs that use them record and install micropython-ssd1306. Checked on the Pico against a stand-in display; a real display is still to try (H blocks). |
| PKG 03 | Done | Reviewed recipes; only listed runtime files extracted; no setup.py; native code refused (U packages). |
| PKG 04 | Done | Dependencies, conflicts, firmware, board and free space checked before writing; plan shows versions and files (U packages, E AT 04). |
| PKG 05 | Done | Distribution and per-file SHA-256 pinned in the catalogue; projects record dependency versions. |
| PKG 06 | Done | Installs to `/lib`; missing, modified, other-version and shadowing copies detected before running; install/repair offered (E AT 05 version conflict). |
| PKG 07 | Done | Install, replace/update, remove (only IDE-owned files; dependents protected), partial installs reported and repaired (H, E AT 09). |
| PKG 08 | Partial (Should) | `.py` modules can be added to projects; `.mpy` files are checked against the board's `.mpy` version and architecture when uploaded to the Pico (U packages). `.mpy` files cannot be stored in a project. |
| PKG 09 | Done | picozero and ssd1306 bundled; availability shown; library packs export/import between browsers without login or internet (E PKG 09). |
| PKG 10 | Done | New packages are new recipe files; catalogue validated at build and load. Feasibility check: PyPI allows direct browser downloads (CORS), so no mirror service is needed. |

## Interface and quality

| ID | Status | Evidence / notes |
| --- | --- | --- |
| UX 01 | Done | Persistent toolbar: Connect, Run, Stop, Pinout, Export, mode; panels for files, Pico, libraries, components; console. |
| UX 02 | Done | Every state has text and icon as well as colour; failures name the operation and a next step. |
| UX 03 | Done† | Keyboard operation and visible focus (E AT 12); accessible names; contrast-checked block and UI colours; text size setting. Blockly 13's keyboard navigation and ARIA apply to the custom blocks. Needs a screen reader pass. |
| UX 04 | Done | Starters: blink an LED, button and LED, dial (analogue sensor), print temperature, plus two Python starters; each lists hardware and libraries. |
| UX 05 | Done† | Short, concrete wording and progressive detail, reviewed for readers aged 8–12 (`wording-review.md`). Ellie-Dee repeats program output in a speech bubble and shows the Pico's state by her pose (`ellie-dee.md`; U ellie, E ellie). Still to test with children (AT 17). |
| L10N 01 | Done | All text in resource files with stable keys, plurals, English fallback, language setting (U i18n, E AT 15). |
| L10N 02 | Done | Identifiers separate from labels; generated code independent of language (U blocks, E AT 15). |
| L10N 03 | Done | Logical CSS; shared direction settings; independent UI and Blocks direction; code always LTR (E AT 18). |
| QUAL 01 | Done | 501 blocks: regeneration ~1 ms, edits ~3 ms, preview ~220 ms, autosave < 2 s on this Mac (E performance). |
| QUAL 02 | Partial | Matrix published; tested on Pico + MicroPython 1.29.0 + picozero 0.6.1 + Chrome 155/macOS. Physical tests of wired components outstanding. |
| QUAL 03 | Done | Everything local; no analytics; package requests documented in About; *Delete my data* after offering to export all projects to one file (E QUAL 03, E projects.spec). |
| QUAL 04 | Done | Imports are data; zip path traversal and expansion limits, also for all-projects files and each project inside them (U archive); console never renders markup (E input test). |
| QUAL 05 | Done | Project format, block set and generator versioned; the all-projects file has its own format version; migration hooks; non-destructive refusal of newer versions (U archive). |
| QUAL 06 | Done | About lists licences of all bundled components, libraries and firmware, and version details for troubleshooting. |

## Acceptance scenarios

| Test | Status | Notes |
| --- | --- | --- |
| AT 01 | Partial | Chrome 155 on macOS; chooser cancel and busy port tested. Other browsers/OSes and the real chooser need manual runs. |
| AT 02 | Done | E acceptance. |
| AT 03 | Done† | Button-and-LED starter uses Detect, Decide (Logic's blocks and Loops) and Do; exported Python is identical to the generated program (E AT 06). Behaviour with a real button still to check. |
| AT 04 | Done | E libraries (the ssd1306 example needs a display). |
| AT 05 | Done | E libraries. |
| AT 06 | Done | E acceptance. |
| AT 07 | Done | E acceptance. |
| AT 08 | Done† | Uses `machine.reset()` instead of unplugging. |
| AT 09 | Done† | Unplug simulated by closing the port; a real unplug also resets the Pico. |
| AT 10 | Done | E acceptance, H. |
| AT 11 | Done | E acceptance, U blocks, H distance sensor. |
| AT 12 | Partial | Keyboard workflow and performance pass; screen reader announcements not yet checked with a screen reader. |
| AT 13 | Done | E offline: prepares, closes the browser, reopens it with no network, then edits blocks and Python, runs and stops, uses the console and file manager, installs both bundled libraries, saves a project on the Pico to run on power up, and exports and imports a project. |
| AT 14 | Partial | Fresh profile with no account or install; not yet run as a standard non-admin OS user. |
| AT 15 | Done | E ui. |
| AT 16 | Done | E offline. |
| AT 17 | Open | Needs children aged 8–12. |
| AT 18 | Done | E ui. |
| AT 19 | Done† | E pico-projects: a Blocks and two Python projects saved side by side, one changed and saved again, a clash and a folder the IDE did not make refused, all opened in a fresh browser, and each chosen in turn to run on power up. Uses `machine.reset()` instead of unplugging. |

## Remaining implementation choices

| Choice | Status |
| --- | --- |
| Target age range | 8–12 (decided 2026-10-14) |
| Additional PyPI library | micropython-ssd1306 0.3 (MIT), under review — change by editing `libraries/recipes` |
| Browser and firmware test versions | Chrome 155 (macOS), MicroPython 1.29.0 |
| Project licence | Apache License 2.0, the same as Blockly (decided 2026-10-14); `LICENSE`, shown in About |
| Hosting for the first release (DEP 01) | Not decided |
| Independent local launch method | Assessed in `deployment.md`; prototype outstanding |
