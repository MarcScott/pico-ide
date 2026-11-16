# Deployment and prerequisites (DEP 01–DEP 04)

## Hosted release (DEP 01)

`npm run build` produces a static site in `dist/` (about 4.2 MB including the bundled libraries and
MicroPython firmware for Pico and Pico W). Any static HTTPS host works; there is no server code, no
database, no accounts and no analytics.

Requirements for the host:

| Requirement | Why |
| --- | --- |
| HTTPS (or `localhost`) | Web Serial and service workers need a secure context. |
| Recommended: `Cache-Control: no-cache` for `index.html`, `sw.js` and `offline-manifest.json` | New versions reach browsers sooner. Not essential: browsers check `sw.js` without using the HTTP cache, and the service worker fetches `offline-manifest.json` and every file with `cache: 'no-store'`, so hosts that cannot set headers (such as GitHub Pages) still work. The IDE only switches version when the user chooses to update. |
| Hashed files in `assets/` may be cached for a long time | Their names change with their contents. |
| Correct `Content-Type` for `.js`, `.css`, `.json`, `.svg`, `.uf2` (`application/octet-stream`) | Standard static hosting does this. |
| Do not send `Permissions-Policy: serial=()` | That would block Web Serial. |
| Do not send `Permissions-Policy: camera=()` | That would block the Teachable Machine model's camera. Everything else works without it. |

The IDE can be served from a sub-path (all URLs are relative).

### Offline preparation

Users choose **Offline use → Prepare for offline use** once while online. The service worker
downloads every file listed in `offline-manifest.json`, checks each SHA-256, and only then makes that
copy active (OFF 01). Updates download into a separate copy and switch only after verification, and
only when the user chooses **Update now** while no program is running and no transfer is in
progress (OFF 04).

### Package downloads

Bundled libraries (picozero, micropython-ssd1306) need no network. Other catalogue entries are
fetched by the browser directly from PyPI (`pypi.org`, `files.pythonhosted.org`); both send
`Access-Control-Allow-Origin: *`, so no mirror or proxy service is needed. Each download is checked
against the hash in the catalogue. PyPI receives an ordinary file request and no project code.

### Teachable Machine models

A Teachable Machine model started from its shareable link is downloaded by the browser from
`teachablemachine.withgoogle.com`, which redirects to `storage.googleapis.com`; both send
`Access-Control-Allow-Origin: *`. The request carries no cookies and no referrer, and nothing from
the project. A model loaded from downloaded files needs no network. TensorFlow.js is part of the
offline copy, so downloaded models work offline. It is one file of 0.84 MB (0.22 MB compressed),
which takes the offline download from 6.7 MB to 7.6 MB, and it is only loaded when a camera
starts. The camera needs the browser's permission, asked for the first time **Start camera** is
chosen. Camera pictures stay in the page: they are not saved or sent anywhere.

### Moving to a new address

Projects are saved in the browser, separately for each web address (scheme, host and port). A new
address starts with no projects: the final address after a trial one, a school-hosted copy
(DEP 02), a local copy (DEP 03), or the same address on another computer. Moving takes two steps:

1. At the old address, choose **Export all projects** in the project menu. This downloads one
   file, `pico-projects-<date>.zip`, with every project in it.
2. At the new address, choose **Import from a file…** in the project menu and choose that file.

Nothing at the new address is replaced: imported projects are added next to any already there,
even with the same names. Settings, the offline copy and downloaded libraries do not move. Choose
**Prepare for offline use** again at the new address, and use a library pack (**Export library
pack** in the Libraries panel) for libraries that were downloaded rather than bundled. Ask learners
to do step 1 before a trial address is closed, while the IDE still opens there.

## Trial on GitHub Pages

A trial copy is published at **https://raspberrypilearning.github.io/pico-ide/**.
`.github/workflows/pages.yml` runs the typecheck, unit tests and production build for every pull
request and every push to `main`, and publishes each push to `main`. The hardware and end-to-end
suites need a Pico and Chrome, so run them locally before merging ([testing.md](testing.md)).

- The site is public even though the repository is private (access-controlled Pages sites need
  GitHub Enterprise Cloud).
- GitHub serves it with its own caching headers, which the IDE copes with (see above), and receives
  visitors' IP addresses as part of serving it.
- Browser storage is separate for each web address. Projects made on the trial address stay there,
  so before the IDE moves to its final address, testers need to choose **Export all projects** there
  and import that file at the new one (see [Moving to a new address](#moving-to-a-new-address)).
  Choose the final address before launch.

## Browser and device policy prerequisites (DEP 04)

| Item | What is needed | Notes |
| --- | --- | --- |
| Browser | Google Chrome or Microsoft Edge (desktop), Chrome on ChromeOS | Web Serial is not available in Firefox, Safari or mobile browsers. |
| Serial permission | The user picks the Pico in the browser's chooser | Normal browser permission; no account. |
| Managed Chrome/Edge | Policy `DefaultSerialGuardSetting` must not be 2 (block); or allow the IDE's origin with `SerialAskForUrls` | The IDE explains when serial access is blocked and cannot override policy. |
| Pre-approved devices (optional) | `SerialAllowUsbDevicesForUrls` with Raspberry Pi vendor ID `0x2E8A` | Lets managed devices skip the chooser for the Pico. |
| Storage | Site data must not be cleared on exit for offline use and autosave | Policies such as `ClearSiteDataOnExit`/`ClearBrowsingDataOnExitList` remove projects and the offline copy. |
| Firmware install | WebUSB access to the Pico's boot ROM (USB `2E8A:0003` for RP2040, `2E8A:000F` for RP2350) | The user picks **RP2 Boot** in the browser's chooser the first time. Managed Chrome/Edge: `DefaultWebUsbGuardSetting` must not be 2 (block), or allow the IDE's origin with `WebUsbAskForUrls`; `WebUsbAllowDevicesForUrls` with those IDs skips the chooser. |
| Firmware install on Windows | Original Pico and Pico W (RP2040) only | The RP2040 boot ROM does not tell Windows to use its built-in WinUSB driver, so WebUSB cannot open it without a driver (for example installed with Zadig). The IDE then offers to save the UF2 onto the `RPI-RP2` drive instead, which needs no driver. Pico 2 boards should not need a driver, because their boot ROM asks Windows for WinUSB. Neither has been tried on Windows yet. |
| Firmware fallback | Saving or copying a `.uf2` file to the `RPI-RP2` or `RP2350` drive | Some managed computers block removable drives; the dialog says so. |
| Camera (Teachable Machine model only) | The user allows the camera the first time **Start camera** is chosen. Managed Chrome/Edge: `VideoCaptureAllowed` must not be false, or the IDE's origin must be listed in `VideoCaptureAllowedUrls` | Where policy blocks the camera, the IDE says it could not use the camera and to ask a teacher; it cannot tell a policy block from a creator who chose not to allow the camera. The link route also needs `teachablemachine.withgoogle.com` and `storage.googleapis.com` allowed by the school's web filter; downloaded model files need neither. Everything else in the IDE works without the camera. |
| OS drivers | None on Windows 10+, macOS, Linux, ChromeOS | MicroPython uses the standard USB CDC class. On Linux the user may need to be in the `dialout` group. |
| Install rights | None | No installer, extension, runtime or helper. Installing the site as an app is optional. |

## School hosting (DEP 02, later)

The same `dist/` folder can be put on a school web server. Points to settle when that phase starts:

- The school server must use HTTPS with a certificate the learner devices trust, because
  `http://` origins (other than localhost) cannot use Web Serial or service workers.
- Online-only catalogue entries need internet access to PyPI; for a closed network either bundle
  them (add `"bundled": true` to the recipe and rebuild) or distribute library packs.

## Independent local distribution (DEP 03, later)

A copied folder opened as `file://` is not a secure context: Web Serial and service workers are not
available there, so the hosted build cannot simply be double-clicked. The launch method needs a
prototype. Options to evaluate against "no installation, no administrator rights":

1. A tiny portable static server binary (for example one per OS) started by the user, serving on
   `http://localhost`, which is a secure context. Needs to run without installation and may be
   blocked by application allow-listing on school computers.
2. Chrome's `--app` with a localhost server as above (same constraint).
3. A packaged browser app runtime is excluded: it is an installation.

Projects saved by a localhost build are tied to that port and origin; the launch method must keep
the same port to keep projects. Projects can be moved in and out with **Export all projects** (see
[Moving to a new address](#moving-to-a-new-address)).
