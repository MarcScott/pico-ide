# Testing on Windows

The IDE was first tested on macOS (see `compatibility-matrix.md`), and the first Windows run is
under **Issues seen so far**. This is the handover for testing and fixing the IDE on a Windows
computer. It is written for two readers:
the person at the Windows computer, and Claude Code running there. Neither the Mac nor the
Claude sessions on it can see the Windows computer, so everything found here goes back through
GitHub (see **Reporting back**).

The person at the computer is needed for the manual checks. The browser's port chooser is outside
the page, so neither Playwright nor Claude can click it.

## Issues seen so far

Add each one here, or as a GitHub issue, with the details listed under **Reporting back**.

### First run, 28 October 2026

Windows 11 Home 26200 (x64), Chrome 156.0.8078.48 and Edge 156.0.4314.50, Raspberry Pi Pico
(RP2040) with MicroPython 1.29.0 on COM6. Local build (`npm run dev`) of `fa396fe`, with the two
fixes below for W 13 and W 14.

Automated, in PowerShell with `PICO_PORT=COM6`: typecheck, `npm test` (106), `npm run build`,
`npm run test:hardware` (94) and `npx playwright test` (33, plus the firmware test skipped
because `PICO_FLASH` was not set) all pass.

| Check | Chrome | Edge | Notes |
| --- | --- | --- | --- |
| W 01 | Pass | Pass | The chooser listed only the Pico. |
| W 02 | Pass | Pass | |
| W 03 | Pass | Pass | |
| W 04 | Pass | Pass | |
| W 05 | Pass | Pass | Thonny, then a second tab. |
| W 06 | Pass | Not run | |
| W 07 | Pass | Not run | Moved from port 1 to port 2 of the same hub. No chooser, and it stayed COM6 (see 3). |
| W 08 | Pass | Not run | `café.txt` uploaded, viewed, renamed to `café2.txt` and downloaded byte for byte. |
| W 09 | Pass | Not run | The Pico's copy keeps CRLF line endings (3 of 3), and MicroPython runs it. |
| W 10 | Pass | Not run | picozero was already on the Pico from the automated tests, so Remove came first. |
| W 11 | Pass | Not run | |
| W 12 | Pass | Not run | Chrome saves `con` and `aux` as `_con.pico.zip` and `_aux.pico.zip`; importing restores the names. |
| W 13 | Fail, then pass with fix 1 | Not run | |
| W 14 | Fail, then pass with fix 2 | Not run | |
| W 15 | Pass | Not run | New local standard account and a fresh Chrome profile. |

1. **Install MicroPython froze on an original Pico (W 13).** Without WinUSB, the PICOBOOT
   interface has no driver, and Chrome never settles `device.open()` or `claimInterface()` for it.
   `chrome://device-log` shows the boot ROM arrive but none of its interfaces, and no error. The
   dialog stayed on "Getting ready…" and could not be closed. Fixed in
   [#21](https://github.com/raspberrypilearning/pico-ide/pull/21): each step now gives up after
   5 seconds, then the driver message leads and **Save to the Pico's drive instead** is the main
   button. Installing straight
   onto a Pico held in BOOTSEL still needs the driver, as expected (**Known problems**, 2).
2. **Dialog buttons off screen at 150% (W 14).** A 1920 × 1080 laptop at Windows' default 150%
   gives Chrome about 1280 × 593 CSS pixels. New project, Add a component and Install MicroPython
   had their main button below the fold. Fixed in
   [#22](https://github.com/raspberrypilearning/pico-ide/pull/22).
3. **COM numbers.** Windows ties the number to the Pico's USB serial number, so the board kept
   COM6 in another socket. A different Pico gets a different number.
4. **Setting up** (not IDE problems):
   - GitHub Desktop's own Git sets `core.autocrlf=true`, so a clone it made before `.gitattributes`
     existed has CRLF files. To fix one: `git config core.autocrlf false`, then
     `git rm --cached -r -q .` and `git reset --hard` with nothing uncommitted.
   - GitHub Desktop clones into Documents, which OneDrive may sync. Keep the clone outside
     OneDrive: `node_modules` is large, and moved files keep OneDrive's placeholder marks until
     they are checked out again.
   - The Claude Code desktop app ran PowerShell, not Git Bash, so use the PowerShell form of
     `PICO_PORT`. With only GitHub Desktop installed, `git` is not on the PATH.
   - `winget install --id OpenJS.NodeJS.22` installs Node 22. Shells that were already open need
     restarting to find it.
5. **Found here, but not about Windows:**
   - Library search covers only the curated catalogue, and "No libraries match your search." does
     not say so. The tester expected it to search PyPI.
   - The toolbar's **Export** has the same download icon as **Download** in Files on the Pico, and
     the tester used it by mistake.
   - `npm ci` reports one high-severity audit warning.

## 1. Set up the Windows computer

Use Windows 10 or 11 on an ordinary x64 PC if you can. Windows on Arm should work, but prebuilt
binaries for the test tools may be missing there (see **Known problems**).

Install:

- **Git for Windows** (git-scm.com), so that `git` works in PowerShell. GitHub Desktop on its
  own does not put `git` on the PATH.
- **Node.js 22**, the version CI uses: from nodejs.org, or `winget install --id OpenJS.NodeJS.22`.
  Restart any shell that was already open.
- **Google Chrome**. Edge is already installed.
- **Claude Code**: the desktop app, or in PowerShell `irm https://claude.ai/install.ps1 | iex`.
  The desktop app runs its commands in PowerShell. Run it on Windows itself, **not in WSL**.
  WSL cannot see the Pico's COM port without USB passthrough, and Playwright there would test a
  Linux Chrome, not the Windows one.
- Optional, for comparison: **Thonny**. Also useful for the "port in use" check.

Get the code. The repository is private, so the GitHub account needs access to
`raspberrypilearning`:

```powershell
git clone -c core.autocrlf=false https://github.com/raspberrypilearning/pico-ide.git
cd pico-ide
npm ci
npm run assets
```

`core.autocrlf=false` keeps the files as they are (LF line endings) and does not convert them to
Windows ones (CRLF). `.gitattributes` asks for the same thing. The setting is there as well in
case Git was installed with "Checkout Windows-style", or the clone is made by GitHub Desktop,
whose own Git converts (see **Issues seen so far**, 4).

`npm run assets` downloads the pinned libraries and MicroPython firmware into `libraries/cache`
and checks their hashes, so the first run needs the internet. `npm run dev`, `npm test` and
`npm run build` run it first, so if it fails, they all fail.

### Find the Pico's port

Plug the Pico in, then either:

- open **Device Manager → Ports (COM & LPT)** and look for **USB Serial Device (COM*n*)**, or
- from the `pico-ide` folder, list the ports Node can see (a Pico has vendor ID `2e8a`):

  ```powershell
  node -e "require('serialport').SerialPort.list().then(l => console.log(l))"
  ```

Windows ties the number to the Pico's serial number, so a Pico usually keeps its number in any
USB socket. A different Pico gets a different number.

### Setting PICO_PORT

The commands in `testing.md` use the macOS form `PICO_PORT=/dev/cu.usbmodem11401 npm …`.
On Windows:

| Shell | Form |
| --- | --- |
| PowerShell (a person, and the Claude Code desktop app) | `$env:PICO_PORT = 'COM3'; npm run test:hardware` |
| Git Bash | `PICO_PORT=COM3 npm run test:hardware` |

## 2. Look after the Pico's files

The test Pico may hold someone's own programs. Before **anything** writes to the board (the
hardware tests, the end-to-end tests, or a manual check that saves or installs):

1. List the root of the board and of `/lib`.
2. If anything is there apart from `/.pico-ide/` and `/lib/`, treat it as the owner's. Copy it to
   the computer and record a SHA-256 hash of each file.
3. Afterwards, check the hashes and put back anything that changed or went missing.

The end-to-end tests back up only `/main.py`, `/hello.py`, `/ran.txt` and the contents of
`/backup` (to `tests/.board-backup`, and restored by the next run if a run is interrupted).
Nothing else is protected. The tests leave behind `/.pico-ide/` (including an empty
`/.pico-ide/run`), `/lib/.pico-ide-packages.json` and `/lib/ssd1306.py`, and the hardware suite
leaves picozero in `/lib`. Remove whichever of these were not there before.

If a file holds passwords or Wi-Fi details, do not print it, quote it or copy it into an issue.

Do not run the firmware tests (`PICO_FLASH=1`) unless asked. For an original Pico or Pico W they
need a WinUSB driver (Zadig) for Node's `usb` package as well as for the browser, and installing a
driver changes the computer. That is the owner's decision.

## 3. Manual checks (needs a person)

Do these in **Chrome** first, then repeat W 01 to W 05 in **Edge**. Use the public trial,
https://raspberrypilearning.github.io/pico-ide/, or a local build (`npm run dev`, then
http://localhost:5173) once `npm run assets` works. Note which one you used.

Before starting, close Thonny, the Arduino IDE, PuTTY and any other program that might have the
Pico open, and keep only one IDE tab open.

| Check | What to do | What should happen |
| --- | --- | --- |
| W 01 Chooser | Choose **Connect**. | The chooser lists only the Pico (as a USB serial device with a COM number). Pick it. |
| W 02 Connected | After picking it. | The console shows the MicroPython version and the board's name, and the toolbar shows it is connected. |
| W 03 Blocks | Project menu → **New project** → **Blink an LED** → **Create project**. Choose **Run**, then **Stop**. | The onboard LED blinks, then stops and goes off. |
| W 04 Python | A Python project: a `while True` loop that prints and sleeps; a program that uses `input()`; Stop on each. | Output appears as it is printed; typing an answer works; Stop stops it. **Restart MicroPython** says it has restarted. |
| W 05 Port in use | Connect to the Pico in Thonny, then choose **Connect** in the IDE. Repeat with a second IDE tab instead of Thonny. | "The Pico is being used by another program or browser tab." After closing Thonny or the other tab, Connect works. |
| W 06 Unplug | While connected, unplug the Pico. Plug it back into the same socket. | "The Pico was disconnected…", then a **Pico plugged in** prompt. Connecting from the prompt needs no chooser. |
| W 07 Other socket | Unplug it, plug it into a different USB socket, choose **Connect**. | Note the old and new COM numbers, and whether the chooser appeared again. |
| W 08 Files on the Pico | Side panel → **On the Pico**: **Upload** a file, open it, **Download** it, **Rename**, **New folder**, **Delete**. Include a file with `é` in its name. | Each step works, and the downloaded file matches the original. |
| W 09 Files from Windows | **Add from computer**: a `.py` file saved in Notepad (Windows line endings). Run it. | It runs. Note whether the Pico's copy has CRLF line endings. |
| W 10 Libraries | **Libraries** → **Install** picozero, run a starter that uses it, then **Remove**. | Installed and checked; the program runs; removed. |
| W 11 Run on power up | **Install to run on power up…** → **Install**. Unplug, then plug into a USB charger or another port with the IDE closed. | The program starts by itself. |
| W 12 Export and import | **Export to a file**, then **Import from a file…**. Try project names with spaces, accents, and `con` or `aux` (names Windows reserves). | The file saves to Downloads (a save dialog appears only if the browser asks where to save) and imports back unchanged. |
| W 13 Install MicroPython | **More options → Install MicroPython**. | Original Pico or Pico W: the message about the extra driver, and the offer to save the UF2 to the `RPI-RP2` drive, which then works. A Pico 2 should install without a driver. |
| W 14 Display scaling | Windows **Settings → Display → Scale** at 125% and 150%, on a laptop screen if you have one. | Nothing is cut off or overlapping; the block palette and console stay usable. |
| W 15 Ordinary user | A standard (non-administrator) Windows account and a new browser profile: repeat W 01 to W 03. | Same as before. No installs or prompts for administrator rights. |

Optional, if a managed (school) computer is available: with the `DefaultSerialGuardSetting` policy
set to 2 (block), choose **Connect**. The IDE should say that the people who look after the
computer have blocked it (see `deployment.md`).

Record the results in a table like this one, and copy it into the PR or issue:

| Check | Chrome | Edge | Notes |
| --- | --- | --- | --- |
| W 01 | Pass | Pass | |

## 4. Automated tests (Claude Code on Windows)

Run in this order, and stop at the first layer that fails. These are in PowerShell; in Git Bash,
put `PICO_PORT=COM3` in front of the command instead.

```powershell
npm run typecheck
npm test
npm run build
$env:PICO_PORT = 'COM3'
npm run test:hardware
```

End-to-end, with the dev server (`npm run dev`, port 5173) and, for the offline tests, the
production build (`npm run build && npm run preview`, port 4173) running in other terminals:

```powershell
$env:PICO_PORT = 'COM3'
npx playwright test
```

Points to bear in mind:

- **The end-to-end tests do not test Chrome's Web Serial.** `tests/e2e/serial-bridge.ts` replaces
  `navigator.serial` with a bridge to Node's `serialport`. A pass means the IDE works on Windows
  with Node handling the port. It does not mean that Chrome's own handling of the port works. The
  manual checks cover that.
- Playwright uses the installed Google Chrome (`channel: 'chrome'` in `playwright.config.ts`). To
  run it against Edge, change the channel to `msedge` for that run.
- The bridge's `/dev/cu.` → `/dev/tty.` name mapping is for macOS and does nothing on Windows.
- The rules in section 2 apply before every hardware or end-to-end run.
- Neither Claude's built-in browser pane nor Playwright can click the port chooser. Leave those
  checks to the person.

## 5. Known problems

Found by reading the code on the Mac. None of them has been seen on Windows yet. Check each one
before you rely on it.

1. **Native modules.** `serialport` and `usb` (dev dependencies, used only by the tests) ship
   prebuilt binaries for Windows x64. If `npm ci` tries to compile them, which is most likely on
   Windows on Arm, install Visual Studio Build Tools with the "Desktop development with C++"
   workload.
2. **Firmware install on an original Pico or Pico W** needs a driver on Windows. This is known and
   expected, and the IDE offers the drive instead (`deployment.md`). It is not a bug to fix.

## Where Windows is most likely to differ

Places to look first when something works on the Mac but not on Windows:

- **Only one program can open a COM port.** Chrome reports `NetworkError: Failed to open serial
  port.`, which the IDE shows as "being used by another program" (`classifyOpenError` in
  `src/transport/webserial.ts`). A leftover Thonny, terminal, second tab or test bridge causes
  this.
- **DTR.** MicroPython sends nothing until the computer turns on DTR. The IDE does that straight
  after opening the port and ignores any error from it (`WebSerialChannel.open`). If connecting
  ends with "The Pico did not answer" although MicroPython is installed, check whether
  `setSignals` failed.
- **The port coming back.** After `machine.reset()`, an unplug or a new socket, Windows can take a
  few seconds to list the port again, and may give it a new COM number. Reconnecting relies on
  Chrome's `connect` event (`src/main.tsx`).
- **Line endings** in files added from Windows, and in anything the IDE compares by content or hash.
- **File names** that Windows does not allow, in exported projects and downloaded Pico files.

`chrome://device-log` (or `edge://device-log`) lists USB and serial events as they happen, which
helps with the last two of these.

## Reporting back

Put each problem in a GitHub issue on `raspberrypilearning/pico-ide`, with:

- Windows version and edition (**Win + R → `winver`**), and whether it is x64 or Arm
- browser and version (`chrome://version` or `edge://version`)
- board and MicroPython version (shown in the console after connecting), and the COM port
- the trial site or a local build, and which commit
- the steps, what should have happened, and what did happen
- the browser console (**F12 → Console**, right-click → **Save as…**) and `chrome://device-log`
- a screenshot if it is about the layout

Fixes go on their own branch, one pull request each, never straight onto `main`. Say in the PR
which Windows checks were run and which were not. When a check passes, update the Windows rows in
`compatibility-matrix.md` and the Windows entry under **Manual checks still needed** in
`testing.md`.
