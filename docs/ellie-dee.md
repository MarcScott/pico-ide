# Ellie-Dee

Ellie-Dee is the LED character at the end of the console. Say "LED" out loud and you have her
name. She repeats the latest thing a program prints in a speech bubble, and her pose shows what the
Pico is doing, so children can follow a program without reading the console (UX 05). The console is
still the full record: Ellie-Dee only ever shows a copy of its latest line.

## Moods

| Mood | When | Pose |
| --- | --- | --- |
| Asleep | No Pico connected | Unlit, eyes closed, "z z" |
| Ready | Connected, with no program running (and in a program's first second) | Faint glow, smiling, waving with a hand on her hip |
| Talking | A program printed in the last 1.5 s | Bright glow, bobbing, gesturing, mouth cycling through four shapes |
| Listening | Output stopped mid-line on a prompt for 0.4 s, which is what `input('Name? ')` does | Cupping an ear, tongue poking out |
| Happy | A program is running, such as a `while True:` loop, once it has been going for a second; and for 4 s after a program finishes | Hopping, both arms waving, sparkles |
| Oops | The program stopped with an error; for 8 s | Gritted teeth, sweat running down her face, scratching her head |

Stopping a program returns her to Ready.

## The speech bubble

- **Program output** goes in a solid bubble: the latest line, or the line being printed if it has
  no newline yet. Fast output updates the bubble in place, at most ten times a second, instead of
  popping a new bubble each time. Long lines are cut after three lines with "More in the console".
- **IDE hints** go in a dashed bubble: on an error she says which line of which file has a problem
  (Python), that the block is highlighted (Blocks), or simply that something went wrong.
- **Not hers to say:** console commands typed at `>>>`, IDE notices, and the echo of a child's own
  answer to `input()`.
- The bubble sits beside her head with its tail angled down to her mouth, and pops in from there.
  It fades after 5 s without new output, and stays faded when a program ends, until the next Run.

## The console's answer line

While a program runs, the console's input line says "Your program is running". Only when Ellie-Dee is
listening, because the program stopped on an `input()` prompt, does it change to "Type your answer
and press Enter" and stand out. Screen readers are told once that the program is asking a question.
Typing an answer works at any time, for programs that call `input()` without a prompt.

## Accessibility

- She is hidden from screen readers (`aria-hidden`); the console is the only part that is
  announced, so nothing is read twice.
- She has nothing to focus or click.
- She keeps still when the computer asks for reduced motion, and when **Let Ellie-Dee move** is off
  in Settings. **Show Ellie-Dee beside the console** hides her altogether.
- Her size follows the console's height. On a narrow console her bubble gets smaller, then
  disappears. When the console is very short she hides.
- Right-to-left layouts mirror her place and her bubble's tail.

## True-to-life details

- Her bent long leg is the anode (+); her short leg is the cathode (−).
- The flat side of her rim marks the cathode, as on a real LED.
- She is the green of the Pico's own LED, and glows brightest while she talks.

## Code

| File | What it does |
| --- | --- |
| `src/app/ellie.ts` | The model: run events and output in, mood and bubble out |
| `src/ui/ellie/drawing.ts` | Her drawing as SVG, one pose per mood |
| `src/ui/EllieDee.tsx` | Docks her at the end of the console |
| `src/ui/styles.css` | Bubble, sizing and animations (`.ellie`, `ld-*`) |
| `tests/unit/ellie.test.ts`, `tests/e2e/ellie.spec.ts` | Behaviour, and the real thing on a Pico |

Her hint text is in `src/i18n/locales/en.json` under `ellie.*`. The name itself is not
translated.
