# Implementation Plan: Emulator Core

Rules for every task:
- **Write or extend the tests first** (`tests/core/*.test.ts`) and see them fail.
- Then implement.
- Then run `npm test`. Keep each task small enough to finish in one Kiro session.

- [x] 1. Project sanity and core types
  - Confirm `npm test` passes with the placeholder test in `tests/core/smoke.test.ts`.
  - Finish the types in `src/core/cpu.ts` (`CpuState`, `CpuSnapshot`, `StepResult`, `StopReason`) per design.md "CPU state model".
  - Add `src/core/sfr.ts` with the SFR address constants and bit-address constants from the design SFR map.
  - _Requirements: 1, 8.4_

- [x] 2. Intel HEX loader
  - [x] 2.1 Tests first:
    - a valid file loads bytes at the right addresses;
    - a bad checksum throws with the line number and leaves code memory unchanged;
    - an address beyond codeSize throws;
    - type 04 is handled;
    - all three `examples/*.hex` files parse.
  - [x] 2.2 Implement `src/core/hex.ts` (parse everything first, then commit).
  - _Requirements: 2.1–2.5_

- [x] 3. Memory model and addressing
  - [x] 3.1 Tests first:
    - direct 00–7Fh hits RAM and 80–FFh hits SFRs;
    - indirect 80–FFh on the 8051 returns 0 and adds a warning;
    - on the 8052 variant, indirect 80–FFh hits upper RAM;
    - register banks follow RS1:RS0;
    - bit addresses 00h, 07h and 7Fh map into 20h–2Fh;
    - bit addresses 90h (P1.0) and D7h (CY) map into SFRs;
    - port pin-read vs latch-read.
  - [x] 3.2 Implement `src/core/memory.ts`: `readDirect`, `writeDirect`, `readIndirect`, `writeIndirect`, `readBit`, `writeBit`, `reg`, `setReg`, `readPortPin`, `readPortLatch`.
  - _Requirements: 4.1–4.9_

- [x] 4. Reset, power-on and the step skeleton
  - [x] 4.1 Tests first:
    - reset values from Requirement 1;
    - NOP (00h) advances PC by 1 and cycles by 1;
    - A5h halts with `IllegalOpcode`.
  - [x] 4.2 Implement `createCpu`, `powerOn`, `reset`, and `step` with an opcode-table dispatch where every entry is "not implemented" except NOP.
  - [x] 4.3 Transcribe the 255-entry table from design.md into `src/core/opcodes.ts` (mnemonic, bytes, cycles).
    - Add a meta-test asserting the table has 255 entries (no A5h) and spot-checking bytes/cycles: 85h=3/2, 84h=1/4, A4h=1/4, 90h=3/2, D8h=2/2, 75h=3/2.
  - _Requirements: 1, 3.1–3.3_

- [x] 5. Data transfer group
  - [x] 5.1 Tests first: every MOV form, including:
    - `85 src dst` operand order;
    - MOV DPTR,#data16;
    - MOVC with @A+DPTR and @A+PC (pcNext!);
    - MOVX for all 4 forms;
    - PUSH/POP with SP pre-increment/post-decrement;
    - XCH and XCHD;
    - parity P updated after writes to A.
  - [x] 5.2 Implement.
  - _Requirements: 3.4, 3.11, 4.7, 4.9_

- [x] 6. Arithmetic group
  - [x] 6.1 Tests first:
    - ADD/ADDC/SUBB flag matrix (CY, AC, OV) from design.md;
    - INC/DEC wrap, including INC DPTR FFFFh→0000h;
    - MUL AB (OV);
    - DIV AB, including B=0;
    - DA A cases (e.g. 19h+28h → 41h → DA → 47h; 99h+01h → DA → 00h with CY=1).
  - [x] 6.2 Implement.
  - _Requirements: 3.4–3.8_

- [x] 7. Logical group
  - [x] 7.1 Tests first:
    - ANL/ORL/XRL in all forms, including `direct,#data` on P1 using the latch;
    - CLR/CPL A;
    - RL/RLC/RR/RRC;
    - SWAP.
  - [x] 7.2 Implement.
  - _Requirements: 3, 4.8_

- [x] 8. Boolean group
  - [x] 8.1 Tests first:
    - CLR/SETB/CPL on C and on bits;
    - ANL/ORL C with bit and /bit;
    - MOV C,bit and MOV bit,C;
    - JC/JNC/JB/JNB/JBC (JBC clears the bit only when it jumps).
  - [x] 8.2 Implement.
  - _Requirements: 3, 4.4–4.5_

- [x] 9. Branch group
  - [x] 9.1 Tests first:
    - SJMP forward/back and `SJMP $` → SelfLoop;
    - AJMP/ACALL page math, including code at 07FEh;
    - LJMP/LCALL/RET stack byte order;
    - JMP @A+DPTR;
    - JZ/JNZ;
    - CJNE (all 4 forms) with CY rules;
    - DJNZ Rn and DJNZ direct.
  - [x] 9.2 Implement. Add the meta-test "every opcode except A5h has a handler".
  - _Requirements: 3.9–3.10, 8.3_

- [x] 10. Run control and snapshot
  - [x] 10.1 Tests first:
    - `run(maxCycles)` stops on the cycle budget;
    - breakpoint semantics (Requirement 8.2);
    - `snapshot()` is JSON-serializable;
    - determinism: two runs give equal snapshots.
  - [x] 10.2 Implement `run`, `snapshot`, and `src/core/index.ts` exports.
  - _Requirements: 8.1–8.5_

- [x] 11. Disassembler
  - [x] 11.1 Tests first: the disassembly of all three examples matches the `.asm` listings in `examples/` (symbolic SFR/bit names, resolved targets).
  - [x] 11.2 Implement `src/core/disasm.ts` from the same opcode table.
  - _Requirements: 9.1–9.2_

- [x] 12. Timers
  - [x] 12.1 Tests first, with exact cycle counts:
    - mode 1 from FFF0h overflows after 16 cycles;
    - mode 2 reloads from TH;
    - mode 0 13-bit overflow at 1FFFh;
    - mode 3 split (TH0 sets TF1 via TR1);
    - GATE with INT pin;
    - counter mode on a T0 pin falling edge.
  - [x] 12.2 Implement `src/core/timers.ts` and tick it from `step()`.
  - _Requirements: 5.1–5.6_

- [x] 13. UART mode 1
  - [x] 13.1 Tests first:
    - a write to SBUF emits via `onSerialTx`;
    - TI is set after exactly 960 cycles;
    - `serialRx` with REN sets RI and SBUF reads the RX buffer;
    - a dropped byte gives a warning;
    - a non-mode-1 write gives a warning.
  - [x] 13.2 Implement `src/core/uart.ts`.
  - _Requirements: 6.1–6.5_

- [x] 14. Interrupts
  - [x] 14.1 Tests first:
    - Timer 0 overflow vectors to 000Bh and clears TF0;
    - serial to 0023h without clearing TI;
    - priority order inside a level;
    - high preempts low;
    - one extra instruction after RETI or a write to IE;
    - RET does not end in-service;
    - +2 cycles.
  - [x] 14.2 Implement `src/core/interrupts.ts`.
  - _Requirements: 7.1–7.6_

- [x] 15. Golden example programs
  - [x] 15.1 Test `examples/uart_boo.hex`: the TX bytes are exactly `42 4F 4F 21 0D 0A`, then SelfLoop at 001Fh.
  - [x] 15.2 Test `examples/blink_p1.hex`: P1.0 toggles, and successive toggles are 130,823 cycles apart.
  - [x] 15.3 Test `examples/counter_p2.hex`: P2 shows 00h, 01h, 02h, … on successive passes through address 0004h.
  - _Requirements: all_

- [ ] 16. (Stretch) 8052 variant flag and v2 UART baud from Timer 1 overflows
  - _Requirements: 4.3, 6.2_
  - **Status note (checked against the code):** the task is split in two and only the first half exists.
    - [x] 16a. 8052 variant flag, partly: `createCpu({ variant: '8052' })` (`CpuOptions.variant`, `Variant` in `src/core/cpu.ts`) makes indirect accesses to 80h-FFh hit the upper 128 bytes of RAM (`readIndirect`/`writeIndirect` in `src/core/memory.ts`), and `snapshot().iram` has 256 entries. Test: "indirect 80h+ hits upper RAM on the 8052 and leaves the SFR alone" in `tests/core/instructions.test.ts`. The app itself always creates an 8051.
    - [ ] 16b. Still not implemented for the 8052: Timer 2 and its SFRs (T2CON, TL2, TH2, RCAP2L, RCAP2H) and the Timer 2 interrupt source. Unimplemented SFRs give a warning and are ignored (`IMPLEMENTED_SFRS` in `src/core/sfr.ts`).
    - [ ] 16c. The UART still uses the fixed 960-cycle frame (`FRAME_CYCLES` in `src/core/uart.ts`). PCON (87h) exists as a register, but its SMOD bit (double baud rate, "v2") has no effect, and the frame time does not follow Timer 1 overflows.

- [x] 17. Port write hook (added after the original plan)
  - `cpu.onPortWrite(cb)` reports every write to a port latch P0-P3 with the cycle at the end of the instruction, and returns an unsubscribe function. Implemented in `src/core/state.ts` (`portListeners`), `src/core/memory.ts` (`writeDirect`) and `src/core/cpu.ts`. It does nothing when no listener is registered and does not report reset values.
  - Test: "onPortWrite reports every port latch write with its cycle" in `tests/core/peripherals.test.ts`.
  - Used by the LCD and buzzer models (`haunted-breadboard` spec), the lesson runner (`lessons` spec) and the MCP `run_8051` tool (`mcp-server` spec).
  - _Requirements: 4 (port latches), 8 (public API)_

- [x] 18. Property-based tests for the core (added after the original plan)
  - `tests/pbt/pbt.test.ts` (fast-check): ADD/ADDC/SUBB against a bit-level reference for CY, AC and OV; ADD then DA A on packed BCD; MUL AB and DIV AB (including B=0); PSW.P equals the parity of A after every step of random programs; determinism of random programs; PUSH then POP restores value and SP. The assembler and HEX properties are listed in the `assembler` spec.
  - _Requirements: 3.4–3.8, 8.5_
