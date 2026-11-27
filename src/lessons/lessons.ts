// Lesson content. Wiring matches the app: P1 LEDs are lit when the pin is HIGH,
// P3.2 is a push button that reads 0 while pressed, UART mode 1 at 9600 baud.
import type { CheckResult, Lesson, RunResult } from './types';

const hx = (n: number): string => {
  const s = (n & 0xff).toString(16).toUpperCase().padStart(2, '0');
  return (/^[A-F]/.test(s) ? '0' : '') + s + 'h';
};
const p1 = (r: RunResult): number => r.finalSnapshot.sfr[0x10]!;
const p2 = (r: RunResult): number => r.finalSnapshot.sfr[0x20]!;
const ok = (message: string): CheckResult => ({ pass: true, message });
const bad = (message: string, details?: string[]): CheckResult =>
  details ? { pass: false, message, details } : { pass: false, message };

/** Cycles at which bit 0 of P1 changed (the latch starts at FFh). */
function p1Toggles(r: RunResult): number[] {
  const out: number[] = [];
  let bit = 1;
  for (const w of r.portWrites) {
    if (w.port !== 1) continue;
    const b = w.value & 1;
    if (b !== bit) out.push(w.cycle);
    bit = b;
  }
  return out;
}

const UART_SETUP = `TMOD    EQU   89h
TH1     EQU   8Dh
TL1     EQU   8Bh
SCON    EQU   98h
SBUF    EQU   99h
TR1     BIT   8Eh
RI      BIT   98h
TI      BIT   99h
`;

const lantern: Lesson = {
  id: 'lantern',
  title: 'Light the lantern',
  story:
    'The old lighthouse is dark, and the ghost keeper cannot find his way. Only the lantern on pin P1.0 may burn tonight.',
  goal: 'Make P1.0 high (lit) and every other P1 pin low, so that P1 equals 01h.',
  concept:
    'Port 1 (P1) is a row of 8 pins. Writing a number to P1 sets all 8 at once: a 1-bit lights the pin, a 0-bit turns it off. Bit 0 is the rightmost one.',
  hints: [
    'P1 is 8 bits wide. Which bits should be 1, and which should be 0?',
    'Only bit 0 is on, so in binary the value is 00000001.',
    'Change the number after MOV P1,# to 01h.',
  ],
  starter: `; Lesson 1 - Light the lantern
; Goal: only the lantern P1.0 must be lit (P1 = 01h).
; MOV P1,#value copies a number onto the 8 pins of port 1.
; A 1-bit means "lit", a 0-bit means "dark".

        ORG   0000h
        MOV   P1,#00h        ; <- this puts out every light. Change the number!
        SJMP  $              ; stop here and wait forever
        END
`,
  solution: `        ORG   0000h
        MOV   P1,#01h
        SJMP  $
        END
`,
  run: { maxCycles: 2000 },
  check(r) {
    const v = p1(r);
    if (v === 0x01) return ok('The lantern glows. Only P1.0 burns, just as the keeper wished.');
    if (v === 0xff) return bad('P1 is still 0FFh: every light is burning, because the pins start out high. Only P1.0 should be on, so P1 must be 01h.');
    if (v === 0x00) return bad('P1 ended as 00h: the lighthouse is still dark. Bit 0 (the lantern P1.0) must be 1, so P1 must be 01h.');
    return bad(`P1 ended as ${hx(v)}, but only the lantern P1.0 should be high. In binary only the last bit is 1: P1 must be 01h.`);
  },
};

const souls: Lesson = {
  id: 'souls',
  title: 'Count the souls',
  story:
    'Thirteen restless souls haunt the graveyard, and the ghost clerk must write the number down. He keeps his ledger in the memory cell at address 30h.',
  goal: 'Store the number 13 (0Dh) in internal RAM at address 30h.',
  concept:
    'Internal RAM is a small notebook of numbered cells (addresses). MOV address,#number writes a value into one cell, and it stays there until something changes it.',
  hints: [
    'The instruction MOV 30h,#number puts a number into RAM cell 30h.',
    'Thirteen written in hexadecimal is 0Dh.',
    'Use: MOV 30h,#0Dh (or MOV 30h,#13).',
  ],
  starter: `; Lesson 2 - Count the souls
; Goal: RAM cell 30h must hold the number 13 (0Dh in hexadecimal).
; MOV 30h,#n writes the number n into RAM address 30h.

        ORG   0000h
        MOV   30h,#10        ; <- the clerk miscounted. Fix the number!
        SJMP  $
        END
`,
  solution: `        ORG   0000h
        MOV   30h,#13
        SJMP  $
        END
`,
  run: { maxCycles: 2000 },
  check(r) {
    const v = r.finalSnapshot.iram[0x30]!;
    if (v === 13) return ok('Thirteen souls, safely recorded in the ledger at 30h.');
    if (v === 0) return bad('RAM cell 30h is still empty (00h). Write 13 (0Dh) into it with MOV 30h,#13.');
    return bad(`RAM cell 30h holds ${hx(v)} (${v}), but there are 13 souls: 0Dh.`);
  },
};

const bones: Lesson = {
  id: 'bones',
  title: 'Add the bones',
  story:
    'The skeleton found 25 bones in the crypt and 17 more in the cellar. The ghost accountant needs the total shown on port P2.',
  goal: 'Add R0 and R1 and show the sum on port P2 (P2 must end as 2Ah = 42).',
  concept:
    'The accumulator A is the 8051\'s main calculator. ADD A,Rn adds a register to A and leaves the answer in A. Registers R0-R7 are fast pockets for small numbers.',
  hints: [
    'A already holds the value of R0. Something is missing before the result is shown.',
    'ADD A,R1 adds the content of R1 to A.',
    'Put ADD A,R1 on the line between MOV A,R0 and MOV P2,A.',
  ],
  starter: `; Lesson 3 - Add the bones
; Goal: show R0 + R1 on port P2.
; R0 holds 25 bones, R1 holds 17 bones.
; ADD A,R1 means: A = A + R1.

        ORG   0000h
        MOV   R0,#25
        MOV   R1,#17
        MOV   A,R0           ; A = 25
                             ; <- something is missing here
        MOV   P2,A           ; show A on port 2
        SJMP  $
        END
`,
  solution: `        ORG   0000h
        MOV   R0,#25
        MOV   R1,#17
        MOV   A,R0
        ADD   A,R1
        MOV   P2,A
        SJMP  $
        END
`,
  run: { maxCycles: 2000 },
  check(r) {
    const v = p2(r);
    if (v === 42) return ok('42 bones in all. The accountant nods with hollow eyes.');
    if (v === 0xff) return bad('P2 is still 0FFh, so nothing was written to it. Show the sum with MOV P2,A.');
    if (v === 25) return bad('P2 shows 19h (25): only the bones of R0. Add the bones of R1 as well.');
    return bad(`P2 ended as ${hx(v)} (${v}), but 25 + 17 = 42 = 2Ah.`);
  },
};

const flicker: Lesson = {
  id: 'flicker',
  title: 'Flicker',
  story:
    'A candle in the haunted hall will not stay lit. It must flicker on and off, again and again, to scare the visitors.',
  goal: 'Toggle the lantern pin P1.0 at least 5 times.',
  concept:
    'CPL P1.0 flips a pin: on becomes off, off becomes on. DJNZ Rn,label counts a register down and jumps back until it reaches zero. Together they make a loop.',
  hints: [
    'The loop already flips P1.0 once for every count in R2.',
    'DJNZ R2,LOOP repeats the loop until R2 reaches 0, so R2 sets how many flips happen.',
    'Change MOV R2,#1 to a bigger number such as MOV R2,#10.',
  ],
  starter: `; Lesson 4 - Flicker
; Goal: P1.0 must change (on/off) at least 5 times.
; CPL P1.0     flips the pin.
; DJNZ R2,LOOP subtracts 1 from R2 and jumps to LOOP if R2 is not zero yet.

        ORG   0000h
        MOV   R2,#1          ; <- how many flips? Make it bigger!
LOOP:   CPL   P1.0
        DJNZ  R2,LOOP
        SJMP  $
        END
`,
  solution: `        ORG   0000h
        MOV   R2,#10
LOOP:   CPL   P1.0
        DJNZ  R2,LOOP
        SJMP  $
        END
`,
  run: { maxCycles: 20000 },
  check(r) {
    const n = p1Toggles(r).length;
    if (n >= 5) return ok(`The candle flickered ${n} times. The visitors are terrified.`);
    if (n === 0) return bad('P1.0 never changed. Use CPL P1.0 inside a loop to flip it again and again.');
    return bad(`P1.0 flipped only ${n} time${n === 1 ? '' : 's'}; it needs at least 5. Make the loop run more times.`);
  },
};

const speak: Lesson = {
  id: 'speak',
  title: 'Speak, spirit',
  story:
    'The ghost can only talk through the serial port, one letter at a time. Teach it to shout BOO!',
  goal: 'Send the text "BOO" over the serial port.',
  concept:
    'The UART sends bytes as letters. Each letter is a number (an ASCII code): B is 42h. Write the byte to SBUF, then wait for TI to say it was sent. DB stores text in program memory and MOVC reads it back.',
  hints: [
    'The set-up and sending loop are fine. Look at the message the ghost reads from.',
    'The text is stored by the DB line near the end of the file.',
    'Change \'BAA!\' to \'BOO!\'.',
  ],
  starter: `; Lesson 5 - Speak, spirit
; Goal: the console must show BOO.
; The serial port is already set up (9600 baud). The ghost sends every
; letter stored at MSG until it meets a 0 byte.

${UART_SETUP}
        ORG   0000h
START:  MOV   TMOD,#20h      ; Timer 1 makes the baud clock
        MOV   TH1,#0FDh      ; 9600 baud
        MOV   TL1,#0FDh
        MOV   SCON,#50h      ; serial mode 1
        SETB  TR1            ; start the clock
        MOV   DPTR,#MSG      ; point at the message
LOOP:   CLR   A
        MOVC  A,@A+DPTR      ; read one letter
        JZ    DONE           ; 0 means: end of text
        MOV   SBUF,A         ; send it
WAIT:   JNB   TI,WAIT        ; wait until it is sent
        CLR   TI
        INC   DPTR           ; next letter
        SJMP  LOOP
DONE:   SJMP  DONE
MSG:    DB    'BAA!',0       ; <- the ghost says the wrong thing!
        END
`,
  solution: `${UART_SETUP}
        ORG   0000h
START:  MOV   TMOD,#20h
        MOV   TH1,#0FDh
        MOV   TL1,#0FDh
        MOV   SCON,#50h
        SETB  TR1
        MOV   DPTR,#MSG
LOOP:   CLR   A
        MOVC  A,@A+DPTR
        JZ    DONE
        MOV   SBUF,A
WAIT:   JNB   TI,WAIT
        CLR   TI
        INC   DPTR
        SJMP  LOOP
DONE:   SJMP  DONE
MSG:    DB    'BOO!',0
        END
`,
  run: { maxCycles: 30000 },
  check(r) {
    const t = r.serialText;
    if (t.includes('BOO')) return ok('BOO! The whole graveyard shivers.');
    if (t === '') return bad('Nothing was sent. The ghost stays silent: write letters to SBUF and wait for TI after each one.');
    return bad(`The ghost said "${t.replace(/[^\x20-\x7e]/g, '?')}" but it must say BOO.`);
  },
};

const PRESS_AT = 2000;

const doorbell: Lesson = {
  id: 'doorbell',
  title: 'The doorbell',
  story:
    'A visitor stands at the haunted door. When he presses the bell (button P3.2), the lamp on P1.0 must light up. Until then the house stays dark.',
  goal: 'Keep P1.0 low until the button P3.2 is pressed, then make P1.0 high.',
  concept:
    'Programs read the outside world through input pins. A button pulls its pin to 0 when pressed, so reading it gives the opposite of what you might expect. CPL C flips the carry flag.',
  hints: [
    'MOV C,P3.2 reads the button. A pressed button reads 0.',
    'The lamp must be lit when the button reads 0, so the value needs flipping before it goes to the lamp.',
    'Put CPL C between MOV C,P3.2 and MOV P1.0,C.',
  ],
  starter: `; Lesson 6 - The doorbell
; Goal: P1.0 must be low (dark) until the button P3.2 is pressed,
; and high (lit) while it is pressed.
; A pressed button pulls its pin to 0; a released button reads 1.

        ORG   0000h
LOOP:   MOV   C,P3.2         ; read the button into the carry flag
                             ; <- something is missing here
        MOV   P1.0,C         ; copy the carry flag to the lamp
        SJMP  LOOP
        END
`,
  solution: `        ORG   0000h
LOOP:   MOV   C,P3.2
        CPL   C
        MOV   P1.0,C
        SJMP  LOOP
        END
`,
  run: { maxCycles: 6000, pinScript: [{ atCycle: PRESS_AT, port: 3, value: 0xfb }] },
  check(r) {
    let before = 1; // the P1 latch starts at FFh
    for (const w of r.portWrites) if (w.port === 1 && w.cycle <= PRESS_AT) before = w.value & 1;
    const after = p1(r) & 1;
    if (before === 1 && after === 0) return bad('The lamp was lit before the bell rang, and it is dark after. It is backwards: a pressed button reads 0, so flip it with CPL C.');
    if (before === 1) return bad('The lamp was already lit before anyone pressed the bell. It must stay dark until the button is pressed.');
    if (after === 0) return bad('The visitor pressed the bell but the lamp did not light. A pressed button reads 0; the lamp needs 1.');
    return ok('Ding-dong! The lamp lights the moment the bell is pressed.');
  },
};

const echo: Lesson = {
  id: 'echo',
  title: 'Echo from beyond',
  story:
    'A whisper comes from the other side: "ghost". The spirit repeats every letter you send, but only in a tiny voice. Make it SHOUT.',
  goal: 'Echo every letter you receive back as a capital letter ("ghost" must come back as "GHOST").',
  concept:
    'Letters are numbers. Lower-case "a" is 61h and capital "A" is 41h, 20h less. Bit 5 of the number marks lower case, and clearing it makes a capital. ANL A,#0DFh clears bit 5.',
  hints: [
    'The program already echoes each letter. Change the letter in A before it is sent back.',
    'A lower-case letter is 20h bigger than its capital. You could subtract 20h, or clear bit 5.',
    'Add ANL A,#0DFh (or CLR ACC.5) right after MOV A,SBUF.',
  ],
  starter: `; Lesson 7 - Echo from beyond
; Goal: send back every received letter in CAPITALS. "ghost" -> "GHOST".
; The test types only lower-case letters.

${UART_SETUP}
        ORG   0000h
START:  MOV   TMOD,#20h
        MOV   TH1,#0FDh      ; 9600 baud
        MOV   TL1,#0FDh
        MOV   SCON,#50h      ; serial mode 1, receiver on
        SETB  TR1
LOOP:   JNB   RI,LOOP        ; wait for a letter
        MOV   A,SBUF         ; read it
        CLR   RI
                             ; <- turn the letter into a capital here
        MOV   SBUF,A         ; send it back
WAIT:   JNB   TI,WAIT
        CLR   TI
        SJMP  LOOP
        END
`,
  solution: `${UART_SETUP}
        ORG   0000h
START:  MOV   TMOD,#20h
        MOV   TH1,#0FDh
        MOV   TL1,#0FDh
        MOV   SCON,#50h
        SETB  TR1
LOOP:   JNB   RI,LOOP
        MOV   A,SBUF
        CLR   RI
        ANL   A,#0DFh
        MOV   SBUF,A
WAIT:   JNB   TI,WAIT
        CLR   TI
        SJMP  LOOP
        END
`,
  run: { maxCycles: 40000, serialInput: 'ghost' },
  check(r) {
    const t = r.serialText;
    if (t === 'GHOST') return ok('GHOST! The spirit roars back at full volume.');
    if (t === '') return bad('The spirit stayed silent. Wait for RI, read SBUF, then send the letter back through SBUF.');
    if (t === 'ghost') return bad('The echo came back as "ghost", unchanged. Turn each letter into a capital before sending it.');
    return bad(`The echo was "${t.replace(/[^\x20-\x7e]/g, '?')}" but it should be "GHOST".`);
  },
};

const heartbeat: Lesson = {
  id: 'heartbeat',
  title: 'Timer heartbeat',
  story:
    'The ghost has a heart that beats at a steady pace, tick, tock, tick, tock. Yours beats unevenly, and the ghost grows uneasy.',
  goal: 'Toggle P1.0 at least 4 times, each toggle the same time after the previous one (within 10%).',
  concept:
    'Timer 0 counts up by itself and sets the flag TF0 when it overflows. To get the same delay every time you must reload the timer after each overflow, otherwise it counts all the way from zero the second time.',
  hints: [
    'The first beat comes after about 46,000 cycles, but the later beats take longer. Why?',
    'After an overflow the timer wraps round to 0000h, so the delay changes. Give it the starting value again.',
    'After CPL P1.0 add MOV TH0,#4Ch and MOV TL0,#00h to reload the timer.',
  ],
  starter: `; Lesson 8 - Timer heartbeat
; Goal: P1.0 must beat at an even pace (equal time between toggles).
; Timer 0 (mode 1) counts up from 4C00h and overflows after 46,080 cycles.

        ORG   0000h
        MOV   TMOD,#01h      ; Timer 0, mode 1 (16-bit)
        MOV   TH0,#4Ch       ; start counting at 4C00h
        MOV   TL0,#00h
        SETB  TR0            ; start the timer
BEAT:   JNB   TF0,BEAT       ; wait for the overflow flag
        CLR   TF0            ; clear the flag
        CPL   P1.0           ; beat!
                             ; <- the timer now keeps counting from 0000h. Reload it!
        SJMP  BEAT
        END
`,
  solution: `        ORG   0000h
        MOV   TMOD,#01h
        MOV   TH0,#4Ch
        MOV   TL0,#00h
        SETB  TR0
BEAT:   JNB   TF0,BEAT
        CLR   TF0
        CPL   P1.0
        MOV   TH0,#4Ch
        MOV   TL0,#00h
        SJMP  BEAT
        END
`,
  run: { maxCycles: 300_000 },
  check(r) {
    const t = p1Toggles(r);
    if (t.length < 4) return bad(`P1.0 toggled only ${t.length} time${t.length === 1 ? '' : 's'}; the heart needs at least 4 beats. Wait for the timer with TF0 and flip P1.0 each time.`);
    const gaps = t.slice(1).map((c, i) => c - t[i]!);
    if (Math.min(...gaps) < 1000) return bad('The heart beats far too fast to see. Let Timer 0 set the pace (about 46,000 cycles per beat).');
    const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    const worst = Math.max(...gaps.map((g) => Math.abs(g - mean) / mean));
    const first = t[0]!;
    // The first beat counts from power-on; include it as an interval from cycle 0.
    const all = [first, ...gaps];
    const mean2 = all.reduce((a, b) => a + b, 0) / all.length;
    const worst2 = Math.max(...all.map((g) => Math.abs(g - mean2) / mean2));
    if (worst > 0.1 || worst2 > 0.1) {
      return bad(
        `The heartbeat is uneven: the gaps between beats were ${all.join(', ')} cycles. Reload TH0 and TL0 after every overflow so each beat takes the same time.`,
        all.map((g) => `${g} cycles`),
      );
    }
    return ok('Tick, tock, tick, tock. A perfectly steady heartbeat.');
  },
};

export const lessons: Lesson[] = [lantern, souls, bones, flicker, speak, doorbell, echo, heartbeat];

export function getLesson(id: string): Lesson | undefined {
  return lessons.find((l) => l.id === id);
}
