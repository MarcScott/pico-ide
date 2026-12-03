# Raspberry Pi Pico Web IDE Requirements Draft

**Draft 0.2 · 13 October 2026 · Updated with agreed product decisions**

Create a browser based IDE that helps children program a Raspberry Pi Pico in MicroPython, using either a text editor or Blockly. Users must be able to connect a Pico by USB, build a program, install supported libraries, run the program, and save their work. The IDE must work offline and must never require an account or login.

The product decisions recorded at the end establish the agreed scope. Detailed behaviour below remains editable. **Must** means required for the first release unless a later delivery phase is explicitly named. **Should** means desirable after the core workflow works. **Later** identifies a subsequent delivery phase; its stated requirements apply when that phase ships. No accounts or login is a hard requirement in every phase. Requirement IDs provide stable references for discussion and implementation.

## Product requirements from the brief

1. The IDE runs in a web browser.
2. It connects to a Raspberry Pi Pico through Web Serial.
3. It supports MicroPython programming and selected MicroPython compatible libraries distributed through PyPI.
4. It uses [Raspberry Pi Foundation Blockly](https://github.com/RaspberryPiFoundation/blockly) and provides hardware blocks that mimic picozero functionality.
5. It retains standard Blockly groups, classifies sensor reading blocks as **Detect**, and classifies output component blocks as **Do**.

**Audience and language:** children are the primary users, with educators supporting them. English is the first language. Interface text, help, and block labels must be easy to translate. Right to left languages are not required in the first release, but the UX and blocks must be designed so they can be added without a rewrite. Python source remains left to right.

## First release scope

| Area | Agreed boundary |
| --- | --- |
| Hardware | Original Raspberry Pi Pico is required. Add Pico W to the first release if hardware testing is available. Pico 2 and Pico 2 W need separate validation before being advertised as supported. |
| Browser | Desktop Chrome and Edge on supported Windows, macOS, and Linux releases; Chrome on ChromeOS. Publish the combinations actually tested and check Web Serial availability at runtime. |
| Installation | Use an existing supported browser without installing an IDE, extension, Python runtime, or desktop helper, and without administrator privileges. The Pico must have compatible MicroPython firmware. |
| Connection | One board per IDE session, using USB Web Serial. Wireless programming and multiple board control are Later. |
| Editors | MicroPython text editing, Blockly editing, and a generated Python preview. |
| Storage and access | Browser local autosave and downloadable project files. No accounts, registration, or login of any kind. No cloud project storage or sync. |
| Offline use | Essential in the first release. After offline preparation, reopen the IDE and complete the core programming workflow without internet access. |
| Libraries | An expandable curated catalogue with picozero and additional tested packages, including PyPI distributions. Bundle the initial supported library set for offline use. |
| Distribution | Hosted first. School hosting and an independent local distribution follow later; both retain the no account and no installation requirements for learners. |
| Language | English first, with translation resources from the outset. Design UX and blocks for future right to left support; do not require it in the first release or apply it to Python source. |
| Firmware | Installation and recovery using the correct UF2 firmware. The IDE installs it from the browser over WebUSB, restarting a Pico that already runs MicroPython into BOOTSEL mode itself; saving the UF2 to the BOOTSEL drive, and copying it there by hand, remain as fallbacks. |
| Other exclusions | Circuit simulation, breakpoints and step debugging, collaboration, classroom management, C/C++, arbitrary desktop Python packages, and automatic conversion of arbitrary Python into blocks. |

Web Serial provides browser access to serial devices and requires the user to choose a port when granting access. Browser feature detection and permission handling are therefore part of the connection workflow. [Chrome Web Serial documentation](https://developer.chrome.com/docs/capabilities/serial)

Firmware setup is a separate workflow: Raspberry Pi documents copying a board specific UF2 file in BOOTSEL mode, then accessing MicroPython over USB serial. It must not be presented as a serial upload to a board that has no working MicroPython runtime. [Raspberry Pi MicroPython setup](https://www.raspberrypi.com/documentation/microcontrollers/micropython.html)

## Offline use and deployment

**ACCESS 01 · Must · Hard requirement:** There must be no accounts, registration, login, passwords, or third party sign in for any IDE feature in any deployment. A learner can begin immediately. Browser permission to select a serial device is still part of Web Serial access.

**OFF 01 · Must:** The first hosted release must work entirely offline after its assets have been saved in the browser. Provide an explicit offline preparation action and report Ready for offline use only after verifying the complete baseline. Reopening the browser and connecting the Pico must not require contacting the hosted service. Installing the site as an operating system app must be optional.

**OFF 02 · Must:** Store the editor, Blockly, custom blocks, generators, styles, fonts, language resources, essential help, examples, baseline libraries, and their dependencies locally. The core workflow must not depend on a CDN, online API, remote font, licence check, or analytics service.

**OFF 03 · Must:** Show whether the application and each library are available offline. A new package or update that is absent locally requires either a supplied library pack or an internet connection; this must not block work using the available set.

**OFF 04 · Must:** Preserve a complete working application and library set until a replacement has been downloaded and verified. Do not update while a program is running or a board transfer is in progress. Handle storage limits, cleared site data, and restricted browser storage with accurate status and export guidance.

**DEP 01 · First release:** Deliver a public HTTPS hosted IDE with the full offline workflow above. Initial preparation needs a connection to the host. Thereafter, the prepared browser runs the IDE locally without internet access while its saved assets remain available.

**DEP 02 · Later school hosting:** Supply a versioned deployment bundle and instructions for hosting the same IDE and baseline libraries on a school server. Learner computers must need only an existing supported browser. Once deployed, school hosting must work without external internet access and without contacting the public service. Document secure origin and browser device permission requirements for the school administrator.

**DEP 03 · Later independent local distribution:** Supply a self contained downloadable or copyable release that can start on a computer with no internet connection and no prior visit to the public service. Require no software installation, installer, administrator privileges, separately installed runtime, browser extension, or disabled browser security. The exact launch method is an engineering decision to prove on each supported desktop platform; a cached hosted site alone does not satisfy this later requirement.

**DEP 04 · Must:** Publish the browser and device policy prerequisites for each delivery method. Test using a standard OS user without installation rights. If a managed browser blocks serial access or local execution, explain the restriction; do not claim the IDE can override school policy.

Web Serial requires a secure context. Service workers can cache an application for offline use, but require a supported secure origin such as HTTPS or localhost. These constraints mean that double clicking an arbitrary file:// build must be tested rather than assumed to work. The portable packaging prototype must establish a compliant way to launch and retain projects. [Web Serial secure contexts](https://developer.mozilla.org/en-US/docs/Web/API/Web_Serial_API) · [Offline service workers](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API/Using_Service_Workers)

**Later delivery checks:** For school hosting, disconnect external internet and complete the core workflow from a school client. For independent local delivery, copy the bundle to a standard user computer with no prior site cache, disconnect all networking, launch it without installation, and complete the same workflow. Neither route may request an account or login.

## Main user journey

1. Open the IDE, create or import a project, and choose Blocks or Python.
2. Connect the Pico and check its firmware and board profile.
3. Configure components and pins, then assemble blocks or write MicroPython.
4. Review any missing libraries and install them onto the Pico.
5. Choose **Run** and observe the physical components and console output.
6. Choose **Stop**, revise the program, and run it again.
7. Save or export the project. Optionally save it on the Pico under its own name, and choose **Run on power up** to pick the saved project that runs when the Pico has power.

The interface must distinguish **saved in this browser**, **exported to a file**, and **uploaded to the Pico**. These are different states.

## Connection and program execution

| ID | Priority | Requirement |
| --- | --- | --- |
| CON 01 | Must | Provide Connect and Disconnect controls, a browser port chooser, and visible states for disconnected, connecting, ready, busy, running, and error. Use a browser supported secure context: HTTPS for hosted deployments, or a validated local launch method. Localhost may be used for local delivery as well as development. No browser security flags or disabled protections may be required. |
| CON 02 | Must | Verify that the selected device responds as MicroPython. Display firmware information and the inferred board profile; allow correction when identification is uncertain. Do not rely only on USB identifiers. |
| CON 03 | Must | Explain permission denial, missing firmware, unsupported browser, occupied port, timeouts, and unplugging in actionable language. A failed connection must preserve the project. |
| CON 04 | Must | Serialize REPL commands, file transfers, and library operations so they cannot corrupt one another. Pause incompatible controls while an operation owns the connection. |
| RUN 01 | Must | Run the selected project entry point on the physical Pico. Show transfer progress, program output, and exceptions. Running must not silently replace the existing startup program. |
| RUN 02 | Must | Provide Stop and Restart runtime as separate actions. Stop requests an interrupt and reports whether the board acknowledged it. A timeout must offer recovery steps rather than claim success. |
| RUN 03 | Must | Provide an explicit Run on power up action that chooses which project saved on the Pico (FILE 03) runs when the Pico has power, or that none does. It writes a short startup entry point, main.py, that runs the chosen project from its own folder in the same way Run does. A main.py the IDE did not make is shown before it is replaced, with an option to back it up. |
| RUN 04 | Must | After disconnect or reconnect, leave execution under user control. Do not automatically rerun a program or repeat an uncertain write. |
| RUN 05 | Must | For generated programs, attempt to stop timers and release configured output devices when execution ends or Stop succeeds. Show that closing the tab or losing USB cannot guarantee that hardware has stopped. |
| RUN 06 | Must | Support a console for output, errors, and interactive MicroPython REPL commands while idle. Handle text input required by a running program. Keep protocol traffic out of the normal console. |

MicroPython exposes a programmatic raw REPL and a raw paste mode with flow control. Its normal interrupt mechanism raises KeyboardInterrupt, which user code can intercept. The proposed transport should use these documented mechanisms while treating interruption and recovery as fallible operations. [MicroPython REPL documentation](https://docs.micropython.org/en/latest/reference/repl.html)

## Python editor and project files

| ID | Priority | Requirement |
| --- | --- | --- |
| PY 01 | Must | Provide syntax highlighting, indentation, line numbers, undo and redo, search and replace, and multiple Python files. Support a named project entry point. |
| PY 02 | Must | Show runtime tracebacks with file and line references where available. Explain common missing module and memory errors without hiding the original message. |
| PY 03 | Should | Provide completion and reference help for the selected MicroPython firmware and supported libraries. Avoid suggesting unavailable desktop Python APIs as supported features. |
| FILE 01 | Must | Keep the project file view separate from the Pico file view. Support listing, reading, creating, uploading, downloading, renaming, and deleting board files and folders. |
| FILE 02 | Must | Make overwrite and delete consequences clear, protect unrelated files, and verify writes before reporting success. On interruption, report which files completed and which need repair. |
| FILE 03 | Must | Save a project on the Pico under a name the user chooses, as its own folder in `/projects` with the same files as an export: the Python files, project.json, and blocks.json for a Blocks project. Several projects can be saved side by side. A project has at most one folder on each Pico; saving it again updates that folder and removes only files from its earlier save. A name used by a different project is replaced only after the user chooses to, with an option to back it up, and a folder the IDE did not make is never written to. Saving never changes main.py or anything outside the folder. |
| FILE 04 | Must | Open a project saved on the Pico, including its blocks, without running code or changing the Pico. When this browser already has the same project, ask whether to keep the browser's copy, replace it with the Pico's, or open the Pico's as a new project. |
| PROJ 01 | Must | Create, rename, duplicate, export, and import projects. Export must contain Python files, Blockly workspace state, component settings, board profile, package versions, and a project format version. |
| PROJ 02 | Must | Autosave locally and restore the last saved state after reload. Show save status and storage failures. Explain that browser storage can be cleared and offer an export backup. |
| PROJ 03 | Must | Importing a project must not run code, install dependencies, or modify the Pico. Validate the archive and show unsupported project or block versions without discarding the original file. |
| PROJ 04 | Must | After offline preparation, reopen the IDE without internet access and use both editors, project save and export, Web Serial, Run and Stop, the console, Pico file operations, saving projects on the Pico and choosing what runs on power up, and bundled or previously saved libraries. See the offline deployment requirements. |

## Blockly categories and editing

Use a pinned, released version of the requested [Blockly project](https://github.com/RaspberryPiFoundation/blockly). Preserve standard block behaviour while adapting generated Python to MicroPython.

Arrange the categories by the build-labs teaching model, **Detect → Decide → Do**. Detect holds inputs, Do holds outputs, and Decide holds the processing in between. Decide is the child-friendly word for process: choosing, repeating, remembering, and calculating. The familiar Blockly categories sit inside Decide as submenus. Functions sits outside the three steps, because a function can package blocks from any of them.

| Category | Place | Intended contents |
| --- | --- | --- |
| Detect | Top level | Configure and read input components and sensors; sensor event blocks where supported; asking for typed input. |
| Decide | Top level, open by default | Conditions, comparisons, Boolean values, and logical operators, shown when Decide is selected. Its submenus follow. |
| Loops | In Decide | Repeat, while, for, break, plus a clearly labelled repeat forever block. |
| Variables | In Decide | Create, read, and change variables. |
| Math | In Decide | Numbers and arithmetic supported by the target runtime. |
| Text | In Decide | Strings and joining. |
| Lists | In Decide | List creation, access, and manipulation. |
| Colour | In Decide | Colour values and RGB helpers, using a compatible Blockly extension where needed. This familiar category is a proposed addition if absent from the selected release. |
| Do | Top level | Configure and control output components such as LEDs, buzzers, servos, and motors; console output. |
| Functions | Top level, after Do | Define and call reusable functions, including return values. |

Blockly documentation uses the familiar Logic, Loops, Math, Text, Lists, Variables, and Functions category names. All except Logic remain as named categories; Logic's blocks are in Decide itself. [Blockly category documentation](https://docs.blockly.com/codelabs/css/categories/)

| ID | Priority | Requirement |
| --- | --- | --- |
| BLK 01 | Must | Use the category names and arrangement above in English: Detect, Decide, and Do at the top level in that order, then Functions. The three steps must read as one sequence even when Decide is open. Translate labels through stable category identifiers for other locales. Each block appears in one category only. Do not put sensor reading blocks under a competing Sensors or Inputs category, or output controls under Outputs. |
| BLK 02 | Must | Provide normal Blockly editing features: drag and drop, zoom, pan, duplicate, delete, undo and redo, and comments. Save block positions, settings, and connections. |
| BLK 03 | Must | Use typed connections for Boolean readings, numbers, text, and statement blocks. Provide understandable defaults, units, tooltips, and missing input warnings. |
| BLK 04 | Must | Let users add and name a component from Detect or Do, select its pins, and reuse it through dropdowns. Generate initialization once per component before use. |
| BLK 05 | Must | Validate pins against the selected board profile, distinguish GP numbers from physical header numbers, restrict analogue inputs to eligible pins, and detect conflicting assignments. |
| BLK 06 | Must | Generate readable MicroPython that imports and uses picozero. Keep any extra helper code small, visible, and included in project export. |
| BLK 07 | Must | Define an explicit program start stack. Function definitions and event handlers are separate; unattached executable stacks must be visibly inactive or reported before Run. |
| BLK 08 | Must | Put delay blocks in Loops and sensor event blocks in Detect. Document whether long operations block, how event callbacks run, and how repeating behaviour stops. Event programs must remain alive after handler registration. |
| BLK 09 | Must | Preserve standard blocks unless the target runtime cannot support them. Implement a compatible generator or show an explicit unsupported warning before execution. |
| BLK 10 | Should | Link a runtime error to the originating block when generated code can be mapped reliably. |

## Agreed picozero coverage

The first release will provide useful component level behaviour and full Python access, without promising a separate block for every picozero method. **Core** below is the agreed first release coverage. **Extended** is a subsequent milestone.

The following class mapping uses the published [picozero API](https://picozero.readthedocs.io/en/latest/api.html). Labels are proposed IDE wording.

| Group | Component mapping | Release coverage |
| --- | --- | --- |
| Detect | Button, Switch, DigitalInputDevice | Core: state, press or release, active or inactive events. |
| Detect | Potentiometer | Core: normalized value and voltage. |
| Detect | Onboard temperature helper | Core: chip temperature reading. |
| Detect | DistanceSensor | Core: distance and valid reading status. |
| Detect | MotionSensor, TouchSensor | Extended: named sensor blocks and events. |
| Detect | TemperatureSensor | Extended: external sensor conversion settings. |
| Do | Onboard LED, LED, DigitalLED, PWMLED | Core: on, off, toggle, brightness, blink, pulse as applicable. |
| Do | RGBLED | Core: colour, brightness, on and off. |
| Do | Buzzer, PWMBuzzer, Speaker | Core: sound, silence, tone, duration, and volume as applicable. |
| Do | Servo | Core: position, minimum, middle, maximum, release. |
| Do | DigitalOutputDevice, PWMOutputDevice | Core: digital state or PWM value. |
| Do | Motor, Robot or Rover, Stepper | Extended: movement and stop controls. |

**DEV 01 · Must:** Each included block needs a documented library mapping, parameter types, defaults, valid ranges, units, and hardware example. Percentages or centimetres in the UI must have explicit conversions to the library representation.

**DEV 02 · Must:** Sensor failures must remain distinguishable from valid zero readings. Show a readable error or validity output for missing measurements. An external temperature block requires a configured conversion.

**DEV 03 · Must:** Component help must include a board appropriate pin diagram and relevant wiring notes, including suitable motor drivers and power arrangements. The onboard temperature reading must be labelled as chip temperature.

**DEV 04 · Must:** Maintain a coverage checklist for the chosen picozero version. For every public device class and operation, record whether it has a block, is accessible only in Python, or is deferred. Library upgrades must not silently change existing block behaviour.

## Relationship between Blocks and Python

**MODE 01 · Must:** Every program has one authoritative editing mode. In Blocks mode, the saved workspace is authoritative and the Python preview is generated and read only.

**MODE 02 · Must:** Provide **Create Python copy** to make an editable Python version. Preserve the original block project. Explain that subsequent edits to the Python copy do not update the blocks.

**MODE 03 · Must:** Python mode supports normal MicroPython code and additional modules. Returning to a saved Blocks project restores that project; it must not discard Python edits.

**MODE 04 · Must:** Generated programs must be exportable and runnable on the Pico with their declared dependencies, without relying on an active browser connection.

Arbitrary Python to Blockly conversion is excluded from the first release. Adding it later would require a separately defined supported language subset and conversion rules.

## Library installation and PyPI support

A PyPI listing is a distribution source, not proof of MicroPython compatibility. MicroPython documents its own mip package system, which does not use PyPI as its default index, and supports installation by copying compatible module files to the device. picozero itself is distributed through PyPI. [MicroPython package management](https://docs.micropython.org/en/latest/reference/packages.html) · [picozero distribution](https://picozero.readthedocs.io/en/latest/)

**Library delivery:** the IDE transfers approved library files from the computer to the Pico through Web Serial. Files can come from the bundled offline library set, a saved library pack, or an online catalogue download. Neither the board nor the computer needs internet access to install libraries already available locally.

| ID | Priority | Requirement |
| --- | --- | --- |
| PKG 01 | Must | Offer a searchable curated catalogue with package name, description, version, source, licence, supported boards and firmware, dependencies, and installed status. |
| PKG 02 | Must | Support picozero plus at least one additional tested MicroPython compatible PyPI package for the release acceptance test. Choose the additional package during the hardware prototype. |
| PKG 03 | Must | Use reviewed installation recipes for approved PyPI distributions. Extract only required runtime files; do not run setup.py or arbitrary build scripts. Reject incompatible native extensions and desktop only dependencies. Pure Python packages still require compatibility testing. |
| PKG 04 | Must | Resolve declared dependencies and check filename conflicts, required firmware, and available storage before installation. Show the version and files that will be written. |
| PKG 05 | Must | Pin package versions and verify downloaded content against recorded hashes. Save dependency information in the project so a known working environment can be recreated. |
| PKG 06 | Must | Install into the appropriate import path, normally /lib. Detect missing or conflicting picozero installations before running blocks and offer an explicit repair or installation action. |
| PKG 07 | Must | Support installation, explicit update, and removal of IDE managed packages. Preserve dependencies still in use and files not owned by the installer. Report partial installs and provide a repair path after disconnection. |
| PKG 08 | Should | Permit advanced users to import local .py modules and compatible .mpy files. Validate .mpy compatibility with the selected firmware and architecture. Imported modules do not automatically receive Blockly blocks. |
| PKG 09 | Must | Include picozero, the additional initial PyPI library, and all their runtime dependencies in the offline bundle. Show which other libraries are available offline. Support export and import of validated library packs so they can be moved between computers without login or internet access. |
| PKG 10 | Must | Keep catalogue entries and installation recipes extensible so new approved packages and sources can be added without rewriting the editor. Validate versions, dependencies, licences, and compatibility before adding them. Broader package support remains a later scope decision. |

A feasibility check must establish whether package metadata and approved files can be fetched directly from the hosted IDE. If browser cross origin restrictions prevent this, use a controlled package mirror or retrieval service. It must require no user account, receive no project source merely to download a package, and remain optional for the core offline workflow. School and local distributions must carry their own baseline library assets.

## Interface and quality requirements

**UX 01 · Must:** Provide a persistent toolbar for Connect, Run, Stop, Save or Export, and the active editing mode. Keep project files, library management, component settings, and the console easy to reach.

**UX 02 · Must:** Distinguish errors, warnings, pending operations, and successful completion using text as well as colour. Every failure message should identify the operation and a next action.

**UX 03 · Must:** Support keyboard operation, visible focus, meaningful accessible names, sufficient contrast, and text resizing. Verify that custom Detect and Do blocks preserve Blockly accessibility features.

**UX 04 · Must:** Include starter projects for blinking an LED, using a button to control an LED, reading an analogue sensor, and printing a sensor value. Each must list required hardware and libraries.

**UX 05 · Must:** Use short, concrete language suitable for children, clear Run and Stop actions, forgiving editing, and simple recovery instructions. Reveal technical detail progressively while retaining access to original errors. Select a target age range before detailed usability testing.

**L10N 01 · Must:** Keep user facing text in translation resources with stable keys, including menus, dialogs, error explanations, help, examples, and custom block labels, tooltips, and dropdowns. Avoid text embedded in images and sentences assembled from fragments. Support an explicit language setting, English fallback, and longer translated text. Only English translation is required initially.

**L10N 02 · Must:** Separate display labels from stable block, category, variable, and project identifiers. Changing the interface language must not change program semantics, saved project compatibility, Python keywords, or library API names.

**L10N 03 · Must for design readiness:** Right to left languages are outside first release language support. Use direction aware layout primitives and shared locale direction settings so the interface and Blockly workspace can support RTL without structural rewrites. Avoid hard coded left and right positioning where start and end are intended. Retain Blockly's direction configuration when building custom blocks. Keep Python source editors, generated Python previews, and code snippets explicitly left to right, independently of the surrounding UX. Localize surrounding labels and explanations; preserve raw code and error content. [Blockly workspace direction](https://docs.blockly.com/guides/configure/configuration_struct/)

**QUAL 01 · Must:** On a recorded reference laptop and supported browser, target under 200 ms for normal editor interactions with 500 blocks, under 1 second for Python regeneration, and local autosave within 2 seconds of an edit. These are proposed acceptance targets to validate during the prototype.

**QUAL 02 · Must:** Test connection, repeated runs, Stop, file operations, and each Core component against real hardware and a pinned stable MicroPython and picozero combination. Publish that compatibility matrix.

**QUAL 03 · Must:** Keep project contents and serial logs local. Do not upload code or enable behavioural analytics without a defined user facing choice. Any package service must document the data it receives and must not introduce accounts or login. Shared computers must offer a clear local data reset action after the user has had an opportunity to export their projects.

**QUAL 04 · Must:** Treat imported projects and package files as data until the user chooses to run or install them. Prevent archive path traversal, excessive archive expansion, and executable markup in console output.

**QUAL 05 · Must:** Version the project format, block definitions, generators, and dependency metadata. Provide migrations or a non destructive incompatibility message when opening older projects.

**QUAL 06 · Must:** Retain required third party licence notices and make dependency versions available for troubleshooting.

## Proposed implementation boundaries

Keep the editor, project storage, Blockly definitions, MicroPython generator, serial transport, board filesystem, and package catalogue as separate modules. This allows transport and package behaviour to be tested without the full interface.

The browser owns editing and project state, including offline application assets and library packs. A single transport manager owns serial access. The Pico executes MicroPython and stores installed programs and libraries. An optional package service supplies additional approved downloads; the core workflow has no server or authentication dependency.

Frontend framework, text editor library, hosting provider, and package service technology remain implementation choices. Select them after a prototype proves connection, run and stop, file transfer, offline package installation, one Detect to Do program, and reopening the IDE offline. Assess the later portable launch method early against the no installation constraint.

## First release acceptance scenarios

All first release Must requirements need verification. These scenarios establish the essential end to end release checks. Separate delivery checks below apply when school hosting and the portable local distribution ship.

| Test | Required result |
| --- | --- |
| AT 01 Connect | On each supported browser and OS combination, select a prepared Pico, show firmware information, and reach Ready. Denied permission or a busy port gives a useful recovery message. |
| AT 02 Python | Create a program with a second imported project module, run it, read output, and navigate to the source of a deliberate error. |
| AT 03 Blocks | Build a button controlled LED program using Detect, Decide (including Loops), and Do. It behaves the same as its exported Python version. |
| AT 04 Library | Install pinned picozero and one additional approved PyPI library onto a clean Pico, then run the documented example for each. No Python installation is required on the computer. |
| AT 05 Invalid library | Reject a deliberately incompatible package before changing board files. A version conflict explains the choices. |
| AT 06 Persistence | Save a block project, reload the browser, and export and import it into a fresh session. Blocks, components, code, and dependency versions are preserved. |
| AT 07 Mode change | Create an editable Python copy, change it, and verify the original block project remains recoverable and unchanged. |
| AT 08 Startup | Verify Run leaves an existing main.py intact. Explicitly choose the project to run on power up, power cycle the Pico, and confirm it runs without the IDE. |
| AT 09 Recovery | Unplug during a file or library transfer. Preserve the browser project, report incomplete work, reconnect, and repair without silently losing unrelated board files. |
| AT 10 Stop | Interrupt a normal loop and recover the console. For code that refuses interruption, report the timeout and recovery options. Verify cleanup behaviour for generated output programs. |
| AT 11 Validation | Reject invalid pins and component name conflicts, flag unconnected required inputs, and distinguish a missing sensor measurement from zero. |
| AT 12 Usability | Complete the core workflow with a keyboard, including opening and closing Decide's submenus. Check error announcements and measure the proposed editor performance targets. |
| AT 13 Offline | Prepare the hosted IDE for offline use, disable all network access, close and reopen the browser, and reconnect a Pico. Create and edit Python and blocks, install the bundled libraries onto a prepared Pico, run and stop a program, use the console and file manager, install a startup program, and export and import a project. No online request may be required for success. |
| AT 14 No accounts or installation | In a fresh browser profile under a standard non administrator OS user, complete the hosted workflow and offline preparation without registration, login, an app installation, an extension, an extra runtime, or elevated privileges. Browser permission to select a serial device is allowed. |
| AT 15 Translation readiness | Load a test locale from translation files only. Verify the interface and custom blocks, including Detect, Decide, and Do, tooltips, and validation messages. Longer strings must remain usable; missing translations fall back to English. Project files and generated Python must remain unchanged. |
| AT 16 Offline resilience | Interrupt an application or library update and reopen offline. The last complete version and projects remain usable. Simulate unavailable browser storage or missing offline assets and verify accurate status and recovery instructions. |
| AT 17 Child usability | Evaluate the core workflow with representative children in the selected age range. Record where labels, help, and recovery steps need improvement before release. |
| AT 18 Future RTL readiness | Review that locale direction, UI layout, and Blockly direction are configurable through shared mechanisms. Prove direction can be selected independently for UX and blocks while Python editing and preview stay left to right. Complete RTL translation and visual conformance are not first release criteria. |
| AT 19 Projects on the Pico | Save a Blocks project and a Python project on the Pico under different names, change one and save it again. Saving under a name another project uses asks before replacing it, and a folder the IDE did not make is refused. Open each from the Pico in a fresh browser session with its blocks or files intact. Choose each in turn to run on power up and confirm after a power cycle that the chosen one runs. |

**Release gate:** all first release Must requirements and acceptance scenarios pass on the declared support matrix, or an explicit scope change is recorded before release. Offline core functionality and no accounts or login are hard release requirements. School and portable delivery must pass their additional checks when those phases ship.

## Agreed product decisions

| Decision | Agreed requirement | Status |
| --- | --- | --- |
| D 01 Audience | Children. English first and easy to translate. Plan UX and blocks for future right to left support without a rewrite; Python remains left to right. | Agreed |
| D 02 Boards | Original Pico first; add Pico W with testing. | Agreed |
| D 03 picozero coverage | Core components first; Extended components next. | Agreed |
| D 04 API depth | Useful beginner blocks plus full Python access; no promise of every method as a block. | Agreed |
| D 05 Blocks and Python | Generated preview and Create Python copy; no automatic reverse conversion. | Agreed |
| D 06 Libraries | Curated PyPI support, with a design that can expand later. Select at least one package beyond picozero. | Agreed |
| D 07 Storage and access | Local autosave and project export. No accounts of any kind, no registration, and no login. | Hard requirement |
| D 08 Offline support | Full core use without internet access is essential, including USB programming and locally available libraries. | Hard requirement |
| D 09 Firmware | Install the UF2 from the browser over WebUSB, with the drive and by-hand routes as fallbacks (changed from "automatic flashing later", 2026-10-20). | Agreed |
| D 10 Distribution | Hosted first, then school hosting and independent local use. Learners must not need installation privileges. | Agreed |
| D 11 Block categories | Arrange blocks by the build-labs Detect → Decide → Do model. Decide means process, so the familiar Blockly categories sit inside it; Functions sits outside because it packages blocks from any step (changed from a flat list of Blockly categories, 2026-10-20). | Agreed |

## Remaining implementation choices

Select the children's target age range, the additional initial PyPI library, exact browser and firmware test versions, and the project's licence. Prove the independent local launch method against the no installation requirement. Choose the first additional translation when needed; a production RTL locale is not required for the first release.

**Suggested first milestone:** connect a real Pico, run and stop MicroPython, transfer a file, install bundled picozero offline, and run a Blockly button to LED example. Close and reopen the browser without a network connection and repeat the workflow. Confirm translation and direction configuration, and test the feasibility of the later portable launch method before committing to its packaging.

