# Wording review for readers aged 8–12 (UX 05)

Review of the English interface text against the target age range chosen on 2026-10-14
(8–12). It covers `src/i18n/locales/en.json` (interface) and `src/i18n/blocks/en.json` (block
labels and tooltips). The aim of UX 05 is short, concrete language with technical detail revealed
progressively and the original error always available. Testing with real children (AT 17) comes
later; [For testing with children](#for-testing-with-children-at-17) lists what to watch for then.

## Summary

- 85 strings changed: 73 interface strings and 12 block tooltips. Every key, placeholder and plural
  form is unchanged. No identifiers, generated Python, block field values or dropdown values changed
  (L10N 01, L10N 02), and no block labels changed.
- Teacher- and admin-facing text was left as it is (see [Audience](#audience)).
- Child-facing strings of six or more words, by estimated reading age:

  | Reading age | Before | After |
  |---|---:|---:|
  | under 9 | 178 | 206 |
  | 9 to 11 | 88 | 101 |
  | 11 to 13 | 38 | 14 |
  | over 13 | 18 | 1 |
  | **Total** | **322** | **322** |

  The 9 to 11 group grew because most of the harder strings moved down into it.
- In the 85 changed strings, the average sentence went from 11.5 to 9.3 words, the longest from 46
  to 24 words (a list of three readings), and sentences over 15 words from 29 to 8. The median
  reading age went from 11.0 to 8.9. Of the 84 changed strings with six or more words, 17 were over
  13 and 30 were 11 to 13 before; none are over 13 and 6 are 11 to 13 after.
- `npm run locales`, `npm run typecheck` and `npx vitest run` pass (61 unit tests, 10 of them
  added by the display work while this review ran). No end-to-end assertion uses text that
  changed; see [Tests](#tests) for the specs to rerun.

## Method

**Reading level.** Flesch-Kincaid grade = 0.39 × (words per sentence) + 11.8 × (syllables per
word) − 15.59, and reading age = grade + 5. Syllables are counted as groups of vowels (including
y) after dropping a silent final *e*, *es* or *ed*, with at least one per word; words of three
letters or fewer count as one. Placeholders such as `{name}` and `%1` count as one-syllable
words. Sentences end at `.`, `!`, `?` or a line break. Strings under six words (buttons, labels,
titles) are not scored, because the formula means nothing for them.

The score is a rough guide. On a one-sentence string a single long word moves it a lot: “Print the
Pico chip temperature every second.” scored 15.7 only because of *temperature*. The score showed
where to look; each change was made for clarity, not for the number. Ten rewrites score slightly
higher than before (by 0.2 to 1.9 years) because a technical term was replaced by a few plain words:
`conn.err.policy`, `conn.steps.firmware2`, `help.python.text`, `conn.connected`, `conn.err.open`,
`explain.pwmChannel`, `problem.pinUnavailable`, `component.pullDown`, `component.pullUp` and
`diagram.pinItem`. All are under 11.5.

### Audience

**Teacher or admin-facing, not changed:** the firmware guide (`firmware.*`), About (`about.*`),
offline preparation (`offline.*`), library details, summaries and packs (`lib.details.*`,
`lib.summary.*`, `lib.pack.*`, `lib.note`, `lib.catalogueMissing`, `lib.testFixture`), compiled
`.mpy` file messages (`picoFiles.mpy*`), developer and test settings (`settings.showAllPorts`,
`settings.developer`, `settings.direction*`, `settings.uiDirection`, `settings.blocksDirection`)
and the hosting errors `conn.err.insecure` and `conn.steps.secure1`.

**Child-facing, reviewed:** everything else, because a child can reach it in the core workflow:
connecting, run and stop messages, console notices, error explanations, block problems, the Add
component dialog, component help and wiring, starters, projects and files, the Pico files panel,
library messages shown around Run, run on power up, repair, Help and the reset dialog, and all block
text.

A few child-facing strings are read by a child but acted on by an adult, such as a browser that
blocks Web Serial. These keep the term the adult needs (“Web Serial”) and say the rest in the
child's words (“Ask your teacher or IT team to check …”).

### Rules used

- One idea per sentence, ideally 15 words or fewer. Lists of wiring steps become one connection per
  sentence.
- Say what to do, using the exact names of the buttons and menu items to choose (“Choose
  MicroPython firmware guide and follow its steps.”). The child then has to find a word on screen,
  not understand it.
- Explain a technical word in a few words where the child needs the idea (module, library, PWM,
  analogue, ultrasonic, MicroPython). Drop it where they do not (pin header, USB serial devices,
  resistor divider, relay module, “tidied away”).
- Keep the pin names needed for wiring (GP15, 3V3(OUT), GND, VBUS, AGND, Trig, Echo and pin
  numbers) and add plain words where they help: “the ground pin AGND (pin 33)”, “VBUS (pin 40),
  which gives 5 V”.
- Keep progressive detail. The console still shows the original traceback first, with “What this
  means:” under it. Connection problems still have “Technical details”. Python terms that Python
  users need, such as `KeyboardInterrupt` and `None`, stay as the detail inside the explanation.
- Prefer active verbs, and the child as the subject, over “the IDE” as the actor where the actor
  does not matter.
- No new sentences assembled from fragments.

## Changed strings

Reading age is before → after. Line breaks in Help text are shown as `<br>`.

### Connecting

| Key | Before | After | Reading age | Why |
|---|---|---|---|---|
| `board.confirm.different` | This looks like a {board}, but the project is set up for a {project}. Pins are checked against the board you choose. | This looks like a {board}, but the project is set up for a {project}. Choose the right board so that your pins can be checked. | 6.6 → 6.6 | Second sentence becomes an instruction with a reason. |
| `conn.connected` | Connected to {board} with MicroPython {version}. If a program was running on the Pico, it was stopped so the IDE can talk to it. | Connected to {board} with MicroPython {version}. If a program was running on the Pico, it was stopped so that you can use the Pico here. | 9.3 → 9.9 | Says what it means for the child (“so that you can use the Pico here”) instead of “so the IDE can talk to it”. |
| `conn.err.policy` | This browser is not allowed to use USB serial devices. This is usually set by a school or organisation. | This browser is not allowed to connect to devices like the Pico. This is usually set by the people who look after this computer. | 11.1 → 11.3 | “USB serial devices” → “devices like the Pico”; says who to ask about it. The adult still gets “Web Serial” in the steps. |
| `conn.err.open` | The Pico could not be opened. | The USB connection to the Pico could not be started. | 7.5 → 8.7 | “could not be opened” sounded like opening the board itself. |
| `conn.steps.browser1` | Open this IDE in Google Chrome or Microsoft Edge on Windows, macOS, Linux or a Chromebook. | Open this page in Google Chrome or Microsoft Edge. Use a computer or a Chromebook. | 14.1 → 10.4 | Two short sentences; the full browser and system list stays in About and Help. |
| `conn.steps.browser2` | Browsers on phones and tablets cannot connect to a Pico. | Phones and tablets cannot connect to a Pico. | 11.0 → 10.2 | Shorter; same sentence as in Help. |
| `conn.steps.policy1` | Ask your teacher or IT administrator whether Web Serial is allowed in this browser. | Ask your teacher or IT team to check that this browser allows Web Serial. | 14.3 → 10.0 | Child asks an adult; “Web Serial” kept so the adult knows what to check. |
| `conn.steps.firmware1` | If your Pico is new, or was used for something else, install MicroPython on it. | If your Pico is new, or was used for something else, it needs MicroPython. | 12.6 → 11.7 | Shorter ending; the next step says how to install it. |
| `conn.steps.firmware2` | Follow the firmware guide, then choose Connect again. | Choose MicroPython firmware guide and follow its steps. Then choose Connect again. | 10.2 → 10.4 | Uses the exact button name, so “firmware” is something to find rather than understand. |
| `conn.steps.wontStop2` | If the program starts by itself every time (it is the Pico's main.py), use the firmware guide to reset the Pico. | Does the program start again each time you plug in the Pico? Then it is saved on the Pico as main.py. Choose MicroPython firmware guide to find out how to reset the Pico. | 14.5 → 9.4 | Bracketed aside becomes a question and an answer; uses the exact button name. |

### Running and stopping

| Key | Before | After | Reading age | Why |
|---|---|---|---|---|
| `run.restarted` | MicroPython restarted. Variables and running timers were cleared. | MicroPython has restarted. All variables are cleared, and things running in the background, like blinking, have stopped. | 14.6 → 10.8 | Explains “running timers were cleared” with an example a child sees (blinking). |
| `run.stoppedEarly` | Program stopped while it was still starting, before it set up its components. Anything left on by an earlier program may still be on: choose Restart MicroPython or run the program again. | Program stopped before it could set up its components. Anything an earlier program switched on may still be on. To switch it off, choose Restart MicroPython or run the program again. | 13.4 → 10.6 | Three short sentences; the fix is said as a purpose (“To switch it off …”). |
| `run.libs.note` | Libraries are copied from this computer to the Pico over USB. No internet connection is needed for libraries saved for offline use. | Libraries are copied to the Pico through the USB cable. Libraries saved for offline use do not need the internet. | 13.0 → 11.0 | “over USB” → “through the USB cable”; second sentence turned round so it starts with its subject. |
| `stopFailed.message` | The IDE asked the program to stop three times, but it kept running. Programs can ignore Stop by catching KeyboardInterrupt. | Stop was sent three times, but the program kept running. A program can ignore Stop if it catches KeyboardInterrupt. | 10.4 → 9.9 | No longer names the IDE as the actor; KeyboardInterrupt kept as the detail Python users need. |
| `stopFailed.hardware` | Closing this tab or unplugging the computer cable cannot guarantee that motors, buzzers or lights have stopped. Check your components. | Closing this tab or unplugging the USB cable may not stop motors, buzzers or lights. Check them to make sure. | 12.8 → 8.7 | “cannot guarantee that … have stopped” → “may not stop”; ends with what to do. |

### Error explanations in the console

| Key | Before | After | Reading age | Why |
|---|---|---|---|---|
| `explain.missingProjectModule` | {module}.py is in your project, but MicroPython could not import it. Check the file name and that it has no errors. | {module}.py is in your project, but your program could not import it. Check the file name, and look for mistakes in that file. | 9.2 → 8.8 | Active voice; “check … that it has no errors” → “look for mistakes in that file”. |
| `explain.missingModule` | MicroPython does not have a module called {module}. Check the spelling. Some desktop Python modules are not available on the Pico. | The Pico has no module called {module}. A module is code that you can import. Check the spelling. Some modules that work on a computer are not on the Pico. | 11.8 → 8.9 | Explains “module” in one short sentence; “desktop Python” → “on a computer”. |
| `explain.memory` | The Pico ran out of memory. Try using smaller lists or text, or split the program into functions. Restart MicroPython to free memory. | The Pico ran out of memory. Try using shorter lists or less text. Splitting the program into functions can also help. Choose Restart MicroPython to free up memory. | 11.4 → 10.7 | One idea per sentence; “Restart MicroPython” named as the menu item to choose. |
| `explain.name` | {name} has not been defined. Check the spelling, and that it is created before it is used. | Python does not know what {name} is. Check the spelling. Make sure it is created before it is used. | 6.6 → 5.5 | “has not been defined” → “Python does not know what … is”. |
| `explain.attribute` | This object does not have that method or property. Check the spelling. | The name after the dot does not exist for this object. Check the spelling. | 8.5 → 7.3 | “method or property” → “the name after the dot”; “object” kept because the error message uses it. |
| `explain.noneValue` | Something had no value (None) when a number or text was needed. If a sensor gave no reading, check its wiring, or use the “got a reading” block before using the value. | Something had no value (None) where a number or text was needed. If a sensor gave no reading, check its wiring. You can also use the “got a reading” block to check before you use the value. | 11.5 → 9.5 | Long second sentence split into two. |
| `explain.type` | A value is the wrong type here, for example text where a number is needed. | A value is the wrong type here. For example, there is text where a number is needed. | 10.2 → 7.3 | Example moved into its own sentence. |
| `explain.value` | A value is not allowed here, for example a number that is too big or a word where a number is needed. | This value cannot be used here. For example, a number may be too big, or there is a word where a number is needed. | 13.0 → 8.8 | Example moved into its own sentence. |
| `explain.pwmChannel` | Two components share a PWM channel. Move one of them to a different pin. | Two components are using the same PWM channel. Only one of them can use it for brightness, sound or a servo. Move one of them to a different pin. | 8.2 → 8.6 | Says what sharing a PWM channel stops you doing (same idea as the blocks warning). |

### Problems shown on blocks

| Key | Before | After | Reading age | Why |
|---|---|---|---|---|
| `problem.unattached` | These blocks are not joined to “when the program starts”, a function or an event, so they will not run. | These blocks will not run. Join them to “when the program starts”, a function or an event. | 10.8 → 6.6 | Leads with the effect, then says what to do. |
| `problem.pinUnavailable` | {pin} is not on this board's pin header. Choose another pin. | You cannot wire anything to {pin} on this board. Choose another pin. | 6.6 → 8.5 | “not on this board's pin header” → what it means in practice. |
| `problem.pinNotAnalogue` | {pin} cannot read analogue values. Use GP26, GP27 or GP28. | {pin} cannot read analogue values, like a dial. Use GP26, GP27 or GP28. | 9.1 → 8.3 | Example (“like a dial”) added for “analogue”. |
| `problem.pwmShared` | {pin} and {otherPin} ({other}) share PWM channel {channel}, so they cannot both be used for brightness, sound or servos. Choose a different pin. | {pin} and {otherPin} ({other}) share PWM channel {channel}. Only one of them can control brightness, sound or a servo. Choose a different pin. | 8.8 → 7.8 | One long sentence split; says what sharing stops you doing. |

### Components: Add dialog, help and wiring

| Key | Before | After | Reading age | Why |
|---|---|---|---|---|
| `component.pinAria` | GP{gp}, header pin {physical} | GP{gp}, pin {physical} | 5.7 → 2.4 | Spoken label matches the visible option (“GP15 · pin 20”); drops “header”. |
| `component.buzzerPassive` | Passive: needs a signal; the volume can change | Passive: the Pico makes the sound, so the volume can change | 8.8 → 8.7 | “needs a signal” → “the Pico makes the sound”. |
| `component.pullDown` | It connects the pin to 3V3 when active | When it is on (active), it connects the pin to 3V3 | 7.3 → 7.6 | Explains “active”, the word the blocks use, as “on”. |
| `component.pullUp` | It connects the pin to GND when active | When it is on (active), it connects the pin to GND | 7.3 → 7.6 | Explains “active”, the word the blocks use, as “on”. |
| `component.err.badName` | Names must start with a letter and use only letters, numbers, spaces and underscores. | Start the name with a letter. Use only letters, numbers, spaces and underscores ( _ ). | 11.7 → 9.2 | Two instructions instead of a rule; shows the underscore character. |
| `help.component.din` | A digital input is any sensor or signal that is either on or off, such as a tilt switch or a module with a digital output. | A digital input reads something that is either on or off. It could be a tilt switch, or a sensor board that sends an on or off signal. | 16.3 → 10.0 | Two sentences; “a module with a digital output” → “a sensor board that sends an on or off signal”. |
| `help.component.pot` | A potentiometer is a dial. The Pico reads how far it is turned as a percentage (0 to 100), a value from 0 to 1, or a voltage from 0 to 3.3 V. | A potentiometer is a dial. The Pico can tell how far it is turned. You can get this as a percent (0 to 100), a value from 0 to 1, or a voltage from 0 to 3.3 V. | 10.9 → 8.6 | Long second sentence split into two. |
| `help.component.distance` | The HC-SR04 sends a sound pulse and times the echo to measure distance in centimetres. If no echo comes back, there is no reading (None), which is different from 0 cm. | The HC-SR04 sends out a short sound that is too high to hear. The Pico times how long the echo takes to come back. From that, it works out the distance in centimetres. If no echo comes back, there is no reading (None). That is not the same as 0 cm. | 10.7 → 6.8 | One step per sentence; explains that the sound is ultrasonic without the word. |
| `help.component.buzzer` | A buzzer makes a beep. Active buzzers beep when switched on. Passive buzzers need a changing signal and can change volume. | A buzzer makes a beep. Active buzzers beep by themselves when switched on. With a passive buzzer, the Pico makes the sound, so the volume can change. | 8.4 → 8.2 | “need a changing signal” → “the Pico makes the sound”, as in the Add dialog. |
| `help.component.dout` | A digital output switches something on or off, such as a relay module or a motor driver input. | A digital output switches something on or off. It can control a relay board, or a motor driver board. | 15.4 → 10.5 | Example in its own sentence; “module” → “board”. |
| `help.component.pwmout` | A PWM output sets a power level from 0 to 100%, for example to control a motor's speed through a driver board. | A PWM output sets a power level from 0 to 100%. It does this by switching on and off very fast. Use it with a driver board to control how fast a motor spins. | 14.1 → 8.4 | Explains what PWM does; example turned into an instruction. |
| `wiring.din` | Connect the sensor's signal wire to the chosen pin, and its power and ground to 3V3(OUT) and GND. | Connect the sensor's signal wire to the chosen pin. Connect its power wire to 3V3(OUT) and its ground wire to GND. | 11.5 → 8.7 | One connection per clause; two sentences. |
| `wiring.pot` | Connect the middle leg to the chosen pin (GP26, GP27 or GP28), one outer leg to 3V3(OUT) (pin 36) and the other outer leg to AGND (pin 33). | Connect the middle leg to the chosen pin (GP26, GP27 or GP28). Connect one outer leg to 3V3(OUT) (pin 36). Connect the other outer leg to the ground pin AGND (pin 33). | 14.7 → 8.3 | One connection per sentence; says that AGND is a ground pin. |
| `wiring.distance` | Connect VCC to VBUS (pin 40) for 5 V, GND to GND, Trig to the trigger pin, and Echo to the echo pin through a resistor divider (1 kΩ and 2 kΩ), because the echo signal is 5 V and Pico pins take only 3.3 V. | Connect VCC to VBUS (pin 40), which gives 5 V. Connect GND to any GND pin, and Trig to the trigger pin. Connect Echo to the echo pin through a 1 kΩ resistor. Then add a 2 kΩ resistor from the echo pin to GND. Echo sends out 5 V, but Pico pins can only take 3.3 V. The two resistors bring it down to a safe level. | 22.5 → 8.6 | One 46-word sentence becomes six; “resistor divider” replaced by how to wire the two resistors. |
| `wiring.rgbled` | Connect each colour leg through its own 330 Ω resistor to its pin. Connect the longest leg (common) to GND. For a common-anode LED, ask for help. | Connect each colour leg to its pin through its own 330 Ω resistor. Connect the longest leg to GND. Some RGB LEDs (common anode) need the longest leg on 3V3 instead. If yours does, ask for help. | 9.1 → 8.0 | Says what a common-anode LED is different about, before “ask for help”. |
| `wiring.speaker` | Connect a passive buzzer or small speaker between the chosen pin and GND. For a louder speaker, use an amplifier board. | Connect one side of the passive buzzer or small speaker to the chosen pin, and the other side to GND. For louder sound, use an amplifier board. | 10.9 → 10.4 | “between the chosen pin and GND” → one side to each. |
| `wiring.servo` | Connect the servo's signal wire (usually orange or yellow) to the chosen pin, the power wire (red) to VBUS (pin 40) and the ground wire (brown or black) to GND. Large servos need their own power supply. | Connect the servo's signal wire (usually orange or yellow) to the chosen pin. Connect the power wire (red) to VBUS (pin 40). Connect the ground wire (brown or black) to GND. Large servos need their own power supply. | 12.3 → 9.3 | One wire per sentence. |
| `wiring.dout` | Connect the module's signal input to the chosen pin and its ground to GND. Never connect a motor directly to a Pico pin: use a driver board. | Connect the signal input of the relay or driver board to the chosen pin. Connect its ground to GND. Never connect a motor straight to a Pico pin. Use a driver board. | 12.2 → 8.8 | “module” → “relay or driver board”; one instruction per sentence. |
| `wiring.pwmout` | Connect the driver board's input to the chosen pin and its ground to GND. Motors must be powered through a driver board, never straight from a Pico pin. | Connect the driver board's input to the chosen pin. Connect its ground to GND. Always power a motor through a driver board, never straight from a Pico pin. | 10.5 → 9.5 | One instruction per sentence; active voice. |
| `diagram.pinItem` | {label}: {gp}, which is header pin {physical} | {label}: {gp}, which is pin {physical} on the diagram | 5.6 → 6.0 | “header pin” → “pin … on the diagram”, where the number is drawn. |

### Starters, projects and files

| Key | Before | After | Reading age | Why |
|---|---|---|---|---|
| `starter.dial.description` | Turn a dial (potentiometer) to change how bright an LED is, and see the reading. | Turn a dial (potentiometer) to make an LED brighter or dimmer. You can see the reading too. | 11.0 → 9.4 | Two short sentences; “brighter or dimmer” instead of “change how bright”. |
| `starter.temperature.description` | Print the Pico chip temperature every second. | Print how warm the Pico's chip is, every second. | 15.7 → 10.0 | Untangles the noun stack “Pico chip temperature”; “how warm” instead of “temperature”, which is in the name. |
| `starter.pythonBlink.description` | The blink program written in MicroPython. | Blink the LED on the Pico, using Python code instead of blocks. | 13.4 → 9.8 | Says what it does and how it differs from the blocks version. |
| `starter.pythonModules.description` | A program that imports a second file from the same project. | A program in two files. main.py imports code from the second file. | 10.9 → 9.5 | Shorter sentences; names the file that does the importing. |
| `project.storageNote` | Projects are saved in this browser on this computer. They are not uploaded anywhere. Export a project to keep a copy or move it to another computer. | Projects are saved in this browser, on this computer only. They are not sent anywhere. To keep a copy, or to move a project to another computer, export it. | 10.8 → 10.7 | “uploaded” → “sent”; the instruction says its purpose first. |
| `import.warn.noEntry` | The start file {name} was missing, so another file was chosen. | The start file {name} was missing. Another file is now the start file. | 11.9 → 9.2 | Two short sentences instead of “…, so another file was chosen”. |
| `import.warn.unknownBoard` | The project was made for a board this IDE does not know ({name}), so it is set to Raspberry Pi Pico. | This project was made for a board called {name}, which this IDE does not know. It is now set to Raspberry Pi Pico. | 11.6 → 7.7 | Board name no longer in brackets mid-sentence; two sentences. |
| `picoFiles.busy` | The Pico is busy. File actions will be available when it is ready. | The Pico is busy. You can use these buttons again when it is ready. | 11.0 → 8.2 | “File actions will be available” → what the child can do. |
| `lib.remove.modified` | These files were changed after the IDE installed them, so they will be kept unless you choose to remove them too: | These files were changed after they were installed. They will be kept, unless you choose to remove them too: | 12.2 → 8.0 | Two sentences; no longer names the IDE as the actor. |
| `lib.install.shadows` | These files would be used instead of the library: {files}. Rename or delete them in the Pico panel after installing. | These files would be used instead of the library: {files}. After installing, rename or delete them in the Pico panel. | 11.6 → 11.6 | Puts “after installing” first, in the order the child does things. |

### Run on power up, repair and reset

| Key | Before | After | Reading age | Why |
|---|---|---|---|---|
| `startup.intro` | Your program will be saved on the Pico as main.py, so it runs by itself whenever the Pico has power, even without a computer. | Your program will be saved on the Pico as main.py. Then it runs by itself when the Pico has power, even with no computer. | 16.5 → 10.3 | Split into two sentences. |
| `startup.done` | Installed. Unplug the Pico and plug it into any USB power to see your program start by itself. | Installed. Unplug the Pico, then plug it into any USB power. Your program will start by itself. | 9.3 → 8.3 | Steps and result in separate sentences. |
| `repair.temps.one` | 1 unfinished file will be tidied away. | 1 unfinished file will be deleted. | 12.4 → 11.4 | “tidied away” is an idiom; “deleted” says what happens. |
| `repair.temps.other` | {count} unfinished files will be tidied away. | {count} unfinished files will be deleted. | 12.4 → 11.4 | “tidied away” is an idiom; “deleted” says what happens. |
| `repair.safe` | Your project is safe. Repair only changes files the IDE was writing; other files on the Pico are not touched. | Your project is safe. Repair only changes the files that were being copied. Other files on the Pico are not touched. | 9.8 → 8.4 | Semicolon sentence split; no longer names the IDE as the actor. |
| `repair.startupAgain` | To finish installing your program to run on power up, choose Install to run on power up again. | Your program is not fully installed yet. To finish, choose Install to run on power up again. | 13.5 → 9.4 | Says the problem first, then the fix, without repeating the long menu name twice. |
| `reset.warning.one` | This deletes your 1 project, settings, saved libraries and the offline copy from this browser. Use it on shared computers when you have finished. | This deletes your 1 project from this browser. It also deletes your settings, saved libraries and the offline copy. Use it when you have finished on a shared computer. | 11.3 → 10.3 | One list per sentence. |
| `reset.warning.other` | This deletes your {count} projects, settings, saved libraries and the offline copy from this browser. Use it on shared computers when you have finished. | This deletes your {count} projects from this browser. It also deletes your settings, saved libraries and the offline copy. Use it when you have finished on a shared computer. | 11.3 → 10.3 | One list per sentence. |

### Help

| Key | Before | After | Reading age | Why |
|---|---|---|---|---|
| `help.connect.text` | Try another USB cable: some cables only charge. If the Pico is new, it may need MicroPython; see the firmware guide. | Try another USB cable. Some cables can only charge. If the Pico is new, it may need MicroPython. Choose MicroPython firmware guide to find out how to install it. | 10.9 → 9.7 | Colon and semicolon sentences split; uses the exact button name. |
| `help.events.text` | Event blocks, like “when button is pressed”, run each time something happens. A program with events keeps running after its other blocks finish, so it can notice the events. A program that uses lights, buzzers or motors also keeps running, so they stay as you set them. Choose Stop to end it; the IDE then switches the components off. | Event blocks, like “when button is pressed”, run each time something happens. A program with events keeps running after its other blocks finish. That way, it can notice the events. A program that uses lights, buzzers or motors also keeps running, so they stay as you set them. Choose Stop to end the program. Stop also switches the components off. | 11.0 → 9.4 | Long sentences split; no longer names the IDE as the actor. |
| `help.python.text` | Python projects can have several files. Run starts the file marked as the start file. Other .py files are copied to the Pico so they can be imported.<br><br>When the Pico is ready, type commands in the console to try things out. | The Pico runs MicroPython, a version of Python made for small boards like the Pico. Python projects can have several files. Run starts the file marked “start”. Other .py files are copied to the Pico so that they can be imported.<br><br>When the Pico is ready, type commands in the console to try things out. | 10.1 → 10.4 | Adds what MicroPython is; “the file marked as the start file” → the label the child sees. |
| `help.stop.text` | Stop asks MicroPython to stop the program. If the program ignores it, the IDE tells you and suggests unplugging the Pico. Closing the browser tab does not stop a program on the Pico. | Stop asks the Pico to stop your program. If the program ignores Stop, unplug the Pico. That always stops it. Closing the browser tab does not stop a program on the Pico. | 10.5 → 8.4 | Tells the child what to do instead of what the IDE does. |
| `help.saving.text` | Saved in this browser: your project is kept on this computer automatically.<br><br>Exported to a file: a copy you can keep, email or open on another computer.<br><br>On the Pico: Install to run on power up saves your program on the Pico as main.py, so it runs without a computer. Run on its own never replaces main.py. | Saved in this browser: your project is kept on this computer as you work.<br><br>Exported to a file: a copy you can keep, email or open on another computer.<br><br>On the Pico: Install to run on power up saves your program on the Pico as main.py. Then it runs without a computer. Choosing Run never changes main.py. | 13.0 → 10.8 | “automatically” → “as you work”; long sentence split; “Run on its own never replaces” → “Choosing Run never changes”. |
| `help.libraries.text` | Some programs need libraries, such as picozero for the Detect and Do blocks. The IDE copies them to the Pico's lib folder. Libraries included with the IDE work offline. | A library is ready-made code that your program can use. The Detect and Do blocks need a library called picozero. The IDE copies libraries to the lib folder on the Pico. The ones that come with the IDE work offline. | 10.7 → 10.1 | Adds what a library is. |
| `help.offline.text` | Choose Offline use and prepare the IDE while you have internet. Afterwards you can open the IDE and program your Pico without a connection. | While you are online, choose Offline use, then Prepare for offline use. After that, you can use the IDE and your Pico with no internet. | 12.3 → 10.3 | Names both things to choose, in order. |

### Block tooltips

| Key | Before | After | Reading age | Why |
|---|---|---|---|---|
| `PICO_WAIT_UNTIL_TOOLTIP` | Pause until the condition becomes true. Events still work while waiting. | Wait here until the condition is true. Event blocks still run while it waits. | 10.9 → 8.2 | “Pause” → “Wait here”, matching the block label. |
| `PICO_DIN_IS_TOOLTIP` | True while the input is active (or inactive). | True while the input is active (on). If you choose inactive, it is true while the input is off. | 11.7 → 9.3 | Explains “active” and “inactive” as on and off. |
| `PICO_EVENT_DIN_TOOLTIP` | Runs the blocks inside each time the input becomes active (or inactive). | Runs the blocks inside each time the input becomes active (turns on). If you choose inactive, they run each time it turns off. | 11.8 → 8.8 | Explains “active” and “inactive” as on and off. |
| `PICO_SETUP_POT_TOOLTIP` | Sets up a dial (potentiometer). It must use an analogue pin: GP26, GP27 or GP28. | Sets up a dial (potentiometer). Use GP26, GP27 or GP28. Only these pins can read a dial. | 9.6 → 6.9 | “analogue pin” → “Only these pins can read a dial” (same words as the Add dialog). |
| `PICO_CHIP_TEMP_TOOLTIP` | The temperature of the Pico's own chip in degrees Celsius, to one decimal place. This is usually a little warmer than the room. | How warm the Pico's own chip is, in degrees Celsius, for example 23.4. The chip is usually a little warmer than the room. | 11.9 → 10.3 | “to one decimal place” shown by an example. |
| `PICO_SETUP_DISTANCE_TOOLTIP` | Sets up an HC-SR04 ultrasonic distance sensor. Readings further than the limit are reported as the limit. | Sets up an HC-SR04 distance sensor. It measures with sound that is too high to hear. Anything further away than the limit reads as the limit. | 11.5 → 8.7 | “ultrasonic” explained; “reported as” → “reads as”. |
| `PICO_DISTANCE_VALID_TOOLTIP` | True if the last distance measurement worked. Use it after measuring the distance. | True if the last distance reading worked. Use it after you measure the distance. | 11.0 → 8.2 | “measurement” → “reading”, the word on the block. |
| `PICO_SERVO_POSITION_TOOLTIP` | Move the servo: 0 is the minimum, 50 is the middle and 100 is the maximum. | Move the servo to a position from 0 to 100. 0 and 100 are the two ends, and 50 is the middle. | 11.9 → 7.6 | Says the range first; same words as the servo help. |
| `PICO_SETUP_RGBLED_TOOLTIP` | Sets up a colour LED with three pins. Use a resistor on each colour leg; the longest leg goes to GND. | Sets up a colour LED with three pins. Use a resistor on each colour leg. The longest leg goes to GND. | 8.1 → 6.7 | Semicolon sentence split. |
| `PICO_SETUP_DOUT_TOOLTIP` | Sets up something that is switched on or off, such as a relay module. | Sets up something that you switch on or off, like a relay board. | 10.9 → 9.0 | Active voice; “relay module” → “relay board”. |
| `PICO_SETUP_PWMOUT_TOOLTIP` | Sets up something whose power level can change, such as a motor through a driver board. | Sets up a part with a power level you can change. For a motor, use a driver board. | 11.9 → 7.3 | Shorter; the driver board becomes an instruction. |
| `PICO_SPEAKER_FREQ_TOOLTIP` | Play a sound of this pitch in hertz (131 or more). The next block waits until it has finished. | Play a sound at this pitch, in hertz (Hz). Bigger numbers make higher sounds. Use 131 or more. The next block waits until it has finished. | 6.2 → 6.0 | Says what the number does. |

## Left as they are, on purpose

**Still scored at reading age 11 or over (15 strings).** Most are short, and one or two long words
set the score:

| Key | Text | Age | Why it stays |
|---|---|---|---|
| `reset.title` | Delete everything saved in this browser | 13.4 | Six-word dialog title; plain words. Used by an end-to-end test. |
| `repair.what.install` | Installing the library {detail} stopped before it finished ({time}). | 12.6 | Clear already. Used by an end-to-end test. |
| `console.inputReady` | Type a MicroPython command and press Enter | 12.4 | Clear already; *MicroPython* sets the score. Used by end-to-end tests. |
| `help.browsers.text` | Use Google Chrome or Microsoft Edge on Windows, macOS or Linux, or Chrome on a Chromebook. … | 11.8 | Browser and system names set the score; the list must stay exact. |
| `conn.steps.firmware1` | If your Pico is new, or was used for something else, it needs MicroPython. | 11.7 | Changed; *MicroPython* sets the score. |
| `lib.install.shadows` | These files would be used instead of the library: {files}. After installing, … | 11.6 | Changed; library install dialog, seldom seen. |
| `component.err.samePin` | Each connection needs a different pin. | 11.4 | Six plain words. |
| `repair.temps.one`, `.other` | 1 unfinished file will be deleted. | 11.4 | Changed; six plain words. |
| `conn.err.policy` | This browser is not allowed to connect to devices like the Pico. … | 11.3 | Changed; see the table above. |
| `lib.reject.firmware` | {name} needs MicroPython {needs} or newer, and this Pico has {has}. … | 11.3 | Mostly for the adult who updates MicroPython. Used by an end-to-end test. |
| `startup.nothingChanged` | The Pico already has this version of your program. | 11.3 | Plain words. |
| `conn.steps.cable` | Try a different USB cable. Some cables only charge and cannot carry data. | 11.0 | Two short sentences. |
| `run.libs.note` | Libraries are copied to the Pico through the USB cable. … | 11.0 | Changed. |
| `lib.installed` | Installed {name} {version} on your Pico and checked every file. | 11.0 | Clear already. Used by an end-to-end test. |

**Labels that other text refers to by name.** Changing these would ripple through many messages
and tests, so they stay, and the messages around them now explain them:

- *Restart MicroPython* (More options menu). The console message after a restart now says what it
  did: variables are cleared and anything running in the background, like blinking, has stopped.
- *MicroPython firmware guide* (menu item and dialog button). Child-facing steps name it exactly
  so that it can be found without knowing the word *firmware*. A plainer name such as “How to
  install MicroPython” is worth trying in AT 17; `lib.reject.firmware` and the end-to-end tests
  would need to follow.
  *Update 2026-10-20:* when the IDE learned to install MicroPython itself, the item became
  **Install MicroPython**, and the messages that name it (`conn.steps.firmware2`,
  `conn.steps.wontStop2`, `lib.reject.firmware`, `help.connect.text`) were changed to match. The
  new dialog text (`firmware.*`) is child-facing and has not been through this review.
- Component names *Digital input*, *Digital output* and *PWM output*. They match the picozero
  classes shown in the Python preview; their help text now says what they are.
- Dropdown labels *active*/*inactive* and *minimum*/*middle*/*maximum*. They match the Python the
  preview shows; the tooltips now explain *active* as “on”.
- *the IDE*. The toolbar shows the name Pico IDE. Where a message needs someone to act, “the IDE”
  stays; where it does not, the message now talks about the child's own actions instead.

**Composed message.** `op.failed` (“{operation} did not work. {reason}”) builds a sentence from an
`op.name.*` phrase, which L10N 01 asks to avoid. It is existing behaviour; fixing it needs a code
change (one full message per operation), so it is left for a separate change.

*Fixed on 2026-10-14.* Each operation now has its own whole message (`op.failed.run`,
`op.failed.upload` and so on), and `op.failed` and `op.name.*` are gone. The same change fixed two
other composed messages: `lib.pack.skipped` and its reason clauses became
`lib.pack.skipped.notApproved` and `lib.pack.skipped.hashMismatch`, and a blocks program now starts
with `run.startingBlocks` (“Running your blocks…”) instead of `run.starting` with
`run.blocksProgram`. The English is unchanged, except that the two “Skipped” messages now end with a
full stop.

## For Marc to check

- `explain.scheduleFull` says “Make event blocks shorter, or wait a little inside them.” Waiting
  inside an event block makes it run longer, which seems to work against the first suggestion,
  since the error comes from events arriving faster than the event blocks finish. I left it
  because changing it changes the advice, not just the wording.
- `wiring.distance` now gives the resistor divider as two concrete steps: Echo to the echo pin
  through 1 kΩ, then 2 kΩ from the echo pin to GND. That gives about 3.3 V from the 5 V echo; worth
  checking against the wiring diagram you use in lessons. Settled on 3 November 2026: the IDE now
  suggests only the HC-SR04P, as the Skill Bricks card does. It runs on 3.3 V and needs no resistors.
- `wiring.rgbled` now says that a common-anode RGB LED needs its longest leg on 3V3 instead of
  GND, before “ask for help”.
- The UX 05 line in `docs/requirements-traceability.md` still says the wording is to be checked
  against the age range; it can now point here. I did not edit it because other sessions share
  that file.

## For testing with children (AT 17)

1. Can children find *Restart MicroPython* and *Install MicroPython* from the messages
   that name them? Both are in the More options menu, and the guide is also a dialog button.
2. Do they read “the IDE” as the name of the app?
3. Wiring: can a child wire the distance sensor and the RGB LED from the text and
   the diagram alone? Do they tell GP numbers from pin numbers (“GP15 · pin 20”, “pin 20 on the
   diagram”)?
4. Component names: *potentiometer (dial)*, *Digital input*, *Digital output*, *PWM output*. Do
   the help texts make them usable?
5. Errors: do children connect “What this means:” to the traceback above it? Do *module*,
   *object*, *None* and *the name after the dot* make sense to 10 to 12 year olds writing Python?
6. *In the background* and *keeps running*: do children understand why a program with events, or
   with a light left on, is still running, and that Stop switches the components off?
7. The *active (on)* wording for digital inputs and the *How is it wired?* choice.
8. Reading load in the longer dialogs: Help, Install to run on power up, the libraries dialog
   before Run, the repair dialog. Note which ones children skip.
9. The youngest readers: many strings are still at reading age 9 to 11. Note where an 8 or 9 year
   old needs an adult to read for them.
10. Messages meant for an adult (blocked browser, library versions, firmware): does the child
    know to fetch one?

## Tests

- `npm run locales` regenerated the en-XA and ar-XB test locales.
- `npm run typecheck` passes.
- `npx vitest run`: 6 files, 61 tests passed (51 before the display work added its tests).
- End-to-end specs were not run (they need the shared Pico). Every quoted string and regular
  expression in `tests/e2e/*.ts` was checked against the new English text; none depends on text
  that changed, so no assertions needed updating. These specs show changed text and are worth
  rerunning on hardware:
  - `acceptance.spec.ts`: the stop-failed dialog, Install to run on power up, the Add component
    dialog (distance sensor wiring).
  - `hardware.spec.ts`: the connected message.
  - `libraries.spec.ts`: the libraries dialog before Run, the repair dialog.
  - `offline.spec.ts`: Install to run on power up, Add component.
  - `files.spec.ts`: the Pico files panel, the reset dialog.
  - `ui.spec.ts`: AT 01 and AT 12 need the Pico; AT 15 and AT 18 do not, and check the regenerated
    test locales.
  - `performance.spec.ts` shows none of the changed text.

## Not covered: OLED display strings

The OLED display strings (`component.display*`, `wiring.display`, `help.component.display`,
`problem.display*`, `problem.i2c*`, `PICO_DISPLAY_*` and others) were added by another session
while this review was running, so they were not edited here and are not in the counts above. Most
already read at age 9 or under. Five are worth a follow-up:

- `component.pinAriaI2c`: “header pin” → “pin”, as in `component.pinAria`.
- `help.component.display` (73 words, age 11.3): split into short sentences (about age 8.8).
- `wiring.display` (age 10.8): one connection per sentence (about age 9.0).
- `PICO_DISPLAY_TEXT_TOOLTIP` (age 11.2): split into short sentences (about age 8.9).
- `problem.displayNotAscii` (age 14.0): “digits” → “numbers”, “appear as” → “show as”.
