# Requirements Document: Emulator Core

## Introduction

The emulator core is a pure TypeScript module (`src/core/`) that models a standard Intel 8051 (MCS-51) microcontroller well enough to run small teaching programs. It covers:
- all 255 defined opcodes, with correct flags and machine-cycle counts;
- internal RAM and the SFR space;
- Timers 0/1;
- the UART in mode 1;
- basic interrupts;
- an Intel HEX loader.

It exposes a deterministic step/run API and a plain-object state snapshot for the UI and the AI helper.

Glossary:
- **Machine cycle:** 12 oscillator periods on the classic 8051.
- **Direct addressing:** an 8-bit address in the instruction. 00h–7Fh is internal RAM; 80h–FFh is the SFR space.
- **Indirect addressing:** `@R0`/`@R1`. It always reaches internal RAM, never SFRs. On the 8051, indirect addresses 80h–FFh have no RAM (on the 8052 they hit the upper 128 bytes).
- **Bank:** one of four sets of R0–R7 at 00h–07h, 08h–0Fh, 10h–17h and 18h–1Fh, selected by PSW.RS1:RS0.

## Requirements

### Requirement 1: Reset state

**User Story:** As a learner, I want the CPU to start from the documented reset state, so that what I see matches the datasheet.

#### Acceptance Criteria
1. WHEN `reset()` is called, THE SYSTEM SHALL set PC=0000h, ACC=00h, B=00h, PSW=00h, SP=07h, DPTR=0000h, and P0, P1, P2 and P3 to FFh.
2. WHEN `reset()` is called, THE SYSTEM SHALL clear TCON, TMOD, TH0, TL0, TH1, TL1, SCON, IE and IP, and reset the machine-cycle counter to 0.
3. WHEN `reset()` is called, THE SYSTEM SHALL keep the loaded code memory unchanged.
4. WHEN `reset()` is called, THE SYSTEM SHALL leave internal RAM unchanged. A separate `powerOn()` SHALL clear internal RAM to 00h, so that power-on state is deterministic.

### Requirement 2: Program loading

**User Story:** As a user, I want to load firmware from an Intel HEX file, so that I can run the bundled examples or my own programs.

#### Acceptance Criteria
1. WHEN a valid Intel HEX string with record types 00 (data) and 01 (EOF) is loaded, THE SYSTEM SHALL write each data byte to code memory at its record address.
2. WHEN a record's checksum does not match, THE SYSTEM SHALL reject the whole file with an error naming the line number, and SHALL NOT change code memory.
3. WHEN a record would write beyond the configured code size (default 64 KiB), THE SYSTEM SHALL reject the file with an error.
4. WHEN a HEX file contains record types 02/04 (segment or extended linear address), THE SYSTEM SHALL apply them only if the result stays inside 64 KiB, and SHALL otherwise reject the file. Types 03/05 SHALL be ignored.
5. WHEN loading succeeds, THE SYSTEM SHALL return the lowest and highest addresses written, so that the UI can focus the code view.

### Requirement 3: Instruction execution

**User Story:** As a learner, I want every 8051 instruction to behave like real silicon, so that programs from books and tutorials run unchanged.

#### Acceptance Criteria
1. WHEN `step()` is called, THE SYSTEM SHALL fetch the opcode at PC, execute exactly one instruction, advance PC by the instruction length (or to the branch target), and return the cycles consumed.
2. WHEN any of the 255 defined opcodes is executed, THE SYSTEM SHALL consume the number of machine cycles listed in the design opcode table (1, 2 or 4).
3. WHEN opcode A5h is fetched, THE SYSTEM SHALL halt with an `IllegalOpcode` stop reason and SHALL NOT change any other state.
4. WHEN an instruction writes to ACC by any path (including direct writes to E0h), THE SYSTEM SHALL update PSW.P so that ACC plus P has even parity (P=1 when ACC has an odd number of 1 bits).
5. WHEN ADD, ADDC or SUBB executes, THE SYSTEM SHALL update CY, AC and OV as defined in the design document.
6. WHEN MUL AB executes, THE SYSTEM SHALL clear CY, store the low byte in A and the high byte in B, and set OV if the product is greater than 0FFh.
7. WHEN DIV AB executes with B≠0, THE SYSTEM SHALL put the quotient in A and the remainder in B and clear CY and OV. WHEN B=0, THE SYSTEM SHALL set OV, clear CY, and leave A and B as defined in the design (implementation-defined; documented).
8. WHEN DA A executes, THE SYSTEM SHALL perform decimal adjust as defined by Intel, using AC and CY, and SHALL set CY if the adjusted result exceeds 99 BCD.
9. WHEN a relative branch is taken, THE SYSTEM SHALL compute the target as (address of the next instruction + signed 8-bit offset) & FFFFh.
10. WHEN AJMP or ACALL executes, THE SYSTEM SHALL form the target from the upper 5 bits of the incremented PC and the 11-bit address in the instruction.
11. WHEN `MOV direct,direct` (85h) executes, THE SYSTEM SHALL treat the first operand byte as the **source** and the second as the **destination**.

### Requirement 4: Memory map and addressing

**User Story:** As a learner, I want direct, indirect and bit addressing to behave exactly as on the 8051, so that the tricky upper-128 distinction is visible and correct.

#### Acceptance Criteria
1. WHEN a direct address 00h–7Fh is accessed, THE SYSTEM SHALL access internal RAM.
2. WHEN a direct address 80h–FFh is accessed, THE SYSTEM SHALL access the SFR at that address. Reads of unimplemented SFR addresses SHALL return 00h and writes to them SHALL be ignored, but logged in the snapshot's `warnings`.
3. WHEN `@R0`/`@R1` addresses 80h–FFh on the 8051 variant, THE SYSTEM SHALL NOT touch SFRs. Reads SHALL return 00h, writes SHALL be ignored, and a warning SHALL be recorded. On the optional 8052 variant, THE SYSTEM SHALL access upper internal RAM instead.
4. WHEN a bit address 00h–7Fh is used, THE SYSTEM SHALL map it to byte 20h + (bit >> 3), bit (bit & 7).
5. WHEN a bit address 80h–FFh is used, THE SYSTEM SHALL map it to SFR byte (bit & F8h), bit (bit & 7).
6. WHEN Rn is accessed, THE SYSTEM SHALL use RAM address (PSW.RS1:RS0 × 8) + n.
7. WHEN PUSH executes, THE SYSTEM SHALL pre-increment SP and then write via indirect addressing. WHEN POP executes, THE SYSTEM SHALL read via indirect addressing and then post-decrement SP.
8. WHEN a read-modify-write instruction (ANL, ORL, XRL, JBC, CPL, INC, DEC, DJNZ, MOV bit,C, CLR bit, SETB bit) targets a port SFR P0–P3, THE SYSTEM SHALL read the port **latch**, not the pin value.
9. WHEN MOVX executes, THE SYSTEM SHALL access a separate 64 KiB external data memory (XRAM) model, initialized to 00h.

### Requirement 5: Timers 0 and 1

**User Story:** As a learner, I want the timers to count and overflow correctly in all four modes, so that delay and baud-rate code works.

#### Acceptance Criteria
1. WHEN TRx=1 and the timer is in timer mode (C/T=0) with GATE=0, THE SYSTEM SHALL increment the timer once per machine cycle.
2. WHEN GATE=1, THE SYSTEM SHALL count only while the INTx pin (P3.2 for Timer 0, P3.3 for Timer 1) is high.
3. WHEN C/T=1 (counter mode), THE SYSTEM SHALL count 1→0 transitions on the Tx pin (P3.4/P3.5) as set via the port-input API. In v1 it SHALL NOT count in any other way.
4. WHEN a timer overflows in modes 0, 1 or 2, THE SYSTEM SHALL set its TFx flag. In mode 2, THE SYSTEM SHALL reload TLx from THx.
5. WHEN Timer 0 is in mode 3, THE SYSTEM SHALL run TL0 as an 8-bit timer controlled by TR0 that sets TF0, and TH0 as an 8-bit timer controlled by TR1 that sets TF1.
6. WHEN Timer 1 is in mode 3, THE SYSTEM SHALL hold Timer 1 (no counting).

### Requirement 6: UART (serial port) mode 1

**User Story:** As a user, I want to see what the program prints on the serial port, so that 'BOO!' appears in the console.

#### Acceptance Criteria
1. WHEN the program writes SBUF with SCON.SM0:SM1 = 01 (mode 1), THE SYSTEM SHALL emit the byte to all `onSerialTx` listeners.
2. WHEN a byte is transmitted, THE SYSTEM SHALL set SCON.TI after the frame time defined in the design (v1: a fixed 960 machine cycles, equal to 10 bits at 9600 baud with an 11.0592 MHz crystal).
3. WHEN the user sends a byte via `serialRx(byte)` and REN=1 and RI=0, THE SYSTEM SHALL place it in the receive SBUF and set SCON.RI. Otherwise, THE SYSTEM SHALL drop the byte and record a warning.
4. WHEN SBUF is read, THE SYSTEM SHALL return the receive buffer, not the last transmitted byte.
5. WHEN SCON selects a mode other than 1, THE SYSTEM SHALL still emit written bytes, but SHALL record a warning that only mode 1 is modeled.

### Requirement 7: Interrupts (basic)

**User Story:** As a learner, I want timer and serial interrupts to vector correctly, so that interrupt-driven examples work.

#### Acceptance Criteria
1. WHEN EA=1, a source's enable bit is set and its flag is set, THE SYSTEM SHALL push the PC (low byte first) and jump to its vector: IE0→0003h, TF0→000Bh, IE1→0013h, TF1→001Bh, RI/TI→0023h.
2. WHEN several requests of the same priority level are pending, THE SYSTEM SHALL serve them in the order IE0, TF0, IE1, TF1, serial.
3. WHEN a high-priority (IP bit set) request arrives during a low-priority handler, THE SYSTEM SHALL preempt it. A same-or-lower priority request SHALL wait for RETI.
4. WHEN vectoring to a timer interrupt, THE SYSTEM SHALL clear that TFx flag. WHEN vectoring to the serial interrupt, THE SYSTEM SHALL NOT clear RI or TI.
5. WHEN the instruction just executed is RETI or a write to IE or IP, THE SYSTEM SHALL execute at least one more instruction before vectoring.
6. WHEN an interrupt is vectored, THE SYSTEM SHALL charge the cycles of the hardware-generated LCALL (2 cycles) in the cycle counter.

### Requirement 8: Run control and debugging

**User Story:** As a user, I want step, run, pause and breakpoints, so that I can explore programs at my own pace.

#### Acceptance Criteria
1. WHEN `run(maxCycles)` is called, THE SYSTEM SHALL execute instructions until maxCycles is reached, a breakpoint address is about to execute, or an illegal opcode halts the CPU. It SHALL return the stop reason.
2. WHEN a breakpoint is set at the current PC and `run` is called, THE SYSTEM SHALL execute at least one instruction before breaking again.
3. WHEN the CPU executes `SJMP $` (80h FEh), THE SYSTEM SHALL report a `SelfLoop` stop reason, so that the UI can show "program finished".
4. WHEN `snapshot()` is called, THE SYSTEM SHALL return a plain, serializable object containing all registers, all four banks, the decoded PSW flags, internal RAM, SFRs, timers, the UART state, the cycle count, the next instruction disassembly and any warnings.
5. WHEN the same program runs for the same number of steps twice from reset, THE SYSTEM SHALL produce identical snapshots (determinism).

### Requirement 9: Disassembly

**User Story:** As a learner, I want to see the instructions around the PC as mnemonics, so that I can follow the program.

#### Acceptance Criteria
1. WHEN `disassemble(addr)` is called, THE SYSTEM SHALL return the mnemonic text, length, bytes and resolved target address (for branches), using the same opcode table as the executor.
2. WHEN an SFR address or a known bit address appears as an operand, THE SYSTEM SHALL print its symbolic name (e.g. `P1`, `TI`, `TR1`).
