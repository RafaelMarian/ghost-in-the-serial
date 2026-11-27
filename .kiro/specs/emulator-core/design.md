# Design Document: Emulator Core

## Overview

`src/core/` is a deterministic, DOM-free interpreter for the standard Intel 8051 (MCS-51). Time is counted in **machine cycles**; one machine cycle is 12 oscillator periods on the classic part. The UI converts cycles to wall time with a configurable crystal frequency (default 11.0592 MHz, i.e. 921,600 machine cycles per second).

```mermaid
flowchart LR
  UI[src/ui panels] -- step/run/reset/loadHex --> API[core/index.ts]
  API --> CPU[cpu.ts\nfetch-decode-execute]
  CPU --> OPS[opcodes.ts\n255-entry table]
  CPU --> MEM[memory.ts\ncode / iram / sfr / xram / bits]
  CPU --> TMR[timers.ts]
  CPU --> UART[uart.ts]
  CPU --> IRQ[interrupts.ts]
  API -- snapshot() --> UI
  API -- snapshot() --> AI[ai-helper (later)]
  UART -- onSerialTx(byte) --> UI
```

### Main loop: one `step()`

1. If `halted`, return a stop reason.
2. `op = code[PC]`. Look up `OPCODES[op]`, which gives `{ mnemonic, bytes, cycles, exec }`.
3. Read the operand bytes and set `PC = (PC + bytes) & 0xFFFF` **before** `exec`, so relative branches and AJMP/ACALL use the address of the next instruction.
4. `exec(cpu, operands)` changes state; branches overwrite PC.
5. `tickPeripherals(cycles)`: for each of the `cycles` machine cycles, advance timers by one, then the UART countdown.
6. `cycleCount += cycles`.
7. Interrupt check (see Interrupts). If one is taken, push PC, jump to the vector and add 2 cycles. Peripherals also tick for those 2 cycles.
8. Recompute `PSW.P` from ACC. This is cheap; or do it on every ACC write via `setA()`.

`run(maxCycles, breakpoints)` loops on `step()`. Before each step except the first, it checks `breakpoints.has(PC)`. It also stops when `cycles >= maxCycles`, on `IllegalOpcode`, or on `SelfLoop` (an `SJMP` whose target is its own address).

## CPU state model

```ts
interface CpuState {
  code: Uint8Array;        // 64 KiB program memory (read-only to the program)
  iram: Uint8Array;        // 256 bytes; 8051 uses 0x00–0x7F, 8052 also 0x80–0xFF (indirect only)
  sfr: Uint8Array;         // 128 bytes, index = addr - 0x80
  xram: Uint8Array;        // 64 KiB external data memory (MOVX)
  pc: number;              // 16-bit
  cycles: number;          // machine cycles since reset
  variant: '8051' | '8052';
  portPins: [number, number, number, number]; // external pin levels, default 0xFF
  irq: { inService: 0 | 1 | 2 /*bitmask of levels*/; blockNext: boolean };
  uart: { rxBuf: number; txCountdown: number };
  halted: null | 'IllegalOpcode';
  warnings: string[];
}
```

ACC, B, PSW, SP, DPL/DPH and the port latches live in `sfr[]` at their real addresses. One source of truth means a direct write such as `MOV 0E0h,#5` behaves exactly like `MOV A,#5`. Use helper getters: `a()`, `setA(v)`, `psw()`, `dptr()`, `reg(n)`, `setReg(n, v)`.

### SFR map (standard 8051)

| Addr | Name | Reset | Bit-addressable |
|---|---|---|---|
| 80h | P0 | FFh | yes |
| 81h | SP | 07h | |
| 82h/83h | DPL/DPH | 00h | |
| 87h | PCON (SMOD = bit 7) | 00h* | |
| 88h | TCON | 00h | yes: TF1 8Fh, TR1 8Eh, TF0 8Dh, TR0 8Ch, IE1 8Bh, IT1 8Ah, IE0 89h, IT0 88h |
| 89h | TMOD | 00h | (GATE1 C/T1 M1 M0 · GATE0 C/T0 M1 M0) |
| 8Ah/8Bh | TL0/TL1 | 00h | |
| 8Ch/8Dh | TH0/TH1 | 00h | |
| 90h | P1 | FFh | yes |
| 98h | SCON | 00h | yes: SM0 9Fh, SM1 9Eh, SM2 9Dh, REN 9Ch, TB8 9Bh, RB8 9Ah, TI 99h, RI 98h |
| 99h | SBUF | — | (write = TX, read = RX buffer) |
| A0h | P2 | FFh | yes |
| A8h | IE | 00h | yes: EA AFh, ES ACh, ET1 ABh, EX1 AAh, ET0 A9h, EX0 A8h |
| B0h | P3 | FFh | yes (RXD P3.0, TXD P3.1, INT0 P3.2, INT1 P3.3, T0 P3.4, T1 P3.5) |
| B8h | IP | 00h | yes: PS BCh, PT1 BBh, PX1 BAh, PT0 B9h, PX0 B8h |
| D0h | PSW | 00h | yes: CY D7h, AC D6h, F0 D5h, RS1 D4h, RS0 D3h, OV D2h, — D1h, P D0h |
| E0h | ACC | 00h | yes |
| F0h | B | 00h | yes |

\* Reserved/unused bits read back as the emulator stores them; reset values shown as 00h for determinism. All other addresses in 80h–FFh are unimplemented. Reads return 00h; writes are ignored and recorded as a warning.

## Memory map and addressing

| Space | Range | Access |
|---|---|---|
| Code | 0000h–FFFFh | fetch, `MOVC A,@A+DPTR`, `MOVC A,@A+PC` |
| Internal RAM, lower 128 | 00h–7Fh | direct **and** indirect |
| — register banks 0–3 | 00h–1Fh | `Rn` = iram[(RS1:RS0)*8 + n] |
| — bit-addressable area | 20h–2Fh | bit addresses 00h–7Fh |
| — general RAM / stack | 30h–7Fh | (stack starts at 08h after reset since SP=07h) |
| SFR space | 80h–FFh | **direct only** |
| Upper RAM (8052 only) | 80h–FFh | **indirect only** (`@Ri`, PUSH/POP) |
| External data (XRAM) | 0000h–FFFFh | `MOVX` only |

**The key distinction:** an address operand in 80h–FFh means different things by mode.
- `MOV A,90h` (direct) reads SFR P1.
- `MOV R0,#90h` / `MOV A,@R0` (indirect) reads internal RAM 90h, which on a plain 8051 does not exist. Policy: return 00h, ignore writes, push a warning such as `"indirect access to 90h: no upper RAM on 8051"`.
- PUSH/POP use indirect addressing. A stack that grows past 7Fh on the 8051 variant raises the same warning (the stack overflow is visible to learners).

**Bit addressing:**
```
bitAddr < 0x80 ? byte = 0x20 + (bitAddr >> 3)   // internal RAM
               : byte = bitAddr & 0xF8           // SFR at an address divisible by 8
bit = bitAddr & 7
```

**Port read semantics:**
- Instructions that **read the pin** (e.g. `MOV A,P1`, `JB P1.0,rel`, `MOV C,P1.0`) return `latch & pins`. This is the quasi-bidirectional port model: a pin is low if the latch is 0 or the outside pulls it low.
- Read-modify-write instructions (ANL, ORL, XRL, JBC, CPL, INC, DEC, DJNZ, MOV bit,C, CLR bit, SETB bit on a port) read the **latch**.
- P0 is modeled the same way (the open-drain detail is ignored in v1).

## Flags

PSW bits: CY (7), AC (6), F0 (5), RS1 (4), RS0 (3), OV (2), bit 1 (user), P (0).

- **P (parity):** always reflects ACC. P = 1 if ACC has an odd number of 1 bits. Writes to PSW.0 by software are overwritten by the hardware value.
- **ADD / ADDC** (`r = a + src + (ADDC ? CY : 0)`):
  - CY = carry out of bit 7 (`r > 0xFF`)
  - AC = carry out of bit 3 (`(a & 0x0F) + (src & 0x0F) + cin > 0x0F`)
  - OV = carry out of bit 6 XOR carry out of bit 7, equivalently `((a ^ r) & (src ^ r) & 0x80) != 0`
- **SUBB** (`r = a - src - CY`):
  - CY = borrow into bit 7 (`r < 0`)
  - AC = borrow into bit 3 (`(a & 0x0F) - (src & 0x0F) - cin < 0`)
  - OV = `((a ^ src) & (a ^ r) & 0x80) != 0`
- **MUL AB:** `p = A*B`, A = p & FFh, B = p >> 8. CY = 0. OV = (p > FFh).
- **DIV AB:** B ≠ 0: A = A / B (integer), B = A mod B, CY = 0, OV = 0. B = 0: CY = 0, OV = 1, A and B **unchanged** (the datasheet calls the result undefined; this is our documented policy).
- **DA A:**
  - Step 1: if `(A & 0x0F) > 9 || AC`, then A += 06h; if that carries past FFh, set CY.
  - Step 2: if `(A >> 4) > 9 || CY`, then A += 60h; if that carries, set CY.
  - DA never clears CY. AC and OV are unaffected.
- **RLC / RRC:** rotate through CY.
- **CJNE:** CY = 1 if dest < src (unsigned), else 0.
- **Boolean ops on C:** `ANL C,bit`, `ANL C,/bit`, `ORL C,bit`, `ORL C,/bit`, `MOV C,bit`, `CLR C`, `SETB C`, `CPL C` change only CY.
- No other instruction changes flags, except by writing PSW directly (or a PSW bit) or by changing ACC (P).

## Branch target rules
- **rel** (SJMP, JZ, JNZ, JC, JNC, JB, JNB, JBC, CJNE, DJNZ): `target = (pcNext + int8(rel)) & 0xFFFF`.
- **AJMP/ACALL addr11:** opcode bits 7–5 = addr bits 10–8, operand byte = addr bits 7–0. `target = (pcNext & 0xF800) | addr11`.
- **LCALL/ACALL:** push pcNext low byte, then high byte (SP pre-incremented each time). **RET/RETI** pop high, then low.
- **JMP @A+DPTR:** `PC = (A + DPTR) & 0xFFFF`; no flags.
- **MOVC A,@A+PC:** uses pcNext (the PC after the 1-byte instruction).
- **JBC:** if the bit is set, clear it and jump.

## Opcode table (all 255 defined opcodes)

The opcode table was generated programmatically. Byte lengths and cycle counts were cross-checked against the SDCC `sdas8051` assembler listing (which annotates each instruction with its oscillator-clock count; 12 clocks = 1 machine cycle). `addr11` opcodes (AJMP = `x1h` with even high nibble, ACALL = `x1h` with odd high nibble) come in 8 copies each, one per 2 KiB page bit pattern.

Operand legend:
- `direct`: 8-bit direct address.
- `#data`: 8-bit immediate.
- `#data16`: 16-bit immediate, high byte first.
- `bit`: bit address.
- `rel`: signed 8-bit offset.
- `addr16`: high byte first.
- `addr11`: see branch rules.

Operand byte order notes:
- `MOV direct,direct` (85h) is encoded `85 src dst`.
- `CJNE …,#data,rel` is encoded `op data rel`.
- `JB/JNB/JBC bit,rel` is encoded `op bit rel`.
- `DJNZ direct,rel` is encoded `D5 direct rel`.

### Opcode map (high nibble × low nibble)

| hi\lo | x0 | x1 | x2 | x3 | x4 | x5 | x6 | x7 | x8 | x9 | xA | xB | xC | xD | xE | xF |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 0x | NOP | AJMP | LJMP | RR | INC | INC | INC | INC | INC | INC | INC | INC | INC | INC | INC | INC |
| 1x | JBC | ACALL | LCALL | RRC | DEC | DEC | DEC | DEC | DEC | DEC | DEC | DEC | DEC | DEC | DEC | DEC |
| 2x | JB | AJMP | RET | RL | ADD | ADD | ADD | ADD | ADD | ADD | ADD | ADD | ADD | ADD | ADD | ADD |
| 3x | JNB | ACALL | RETI | RLC | ADDC | ADDC | ADDC | ADDC | ADDC | ADDC | ADDC | ADDC | ADDC | ADDC | ADDC | ADDC |
| 4x | JC | AJMP | ORL | ORL | ORL | ORL | ORL | ORL | ORL | ORL | ORL | ORL | ORL | ORL | ORL | ORL |
| 5x | JNC | ACALL | ANL | ANL | ANL | ANL | ANL | ANL | ANL | ANL | ANL | ANL | ANL | ANL | ANL | ANL |
| 6x | JZ | AJMP | XRL | XRL | XRL | XRL | XRL | XRL | XRL | XRL | XRL | XRL | XRL | XRL | XRL | XRL |
| 7x | JNZ | ACALL | ORL | JMP | MOV | MOV | MOV | MOV | MOV | MOV | MOV | MOV | MOV | MOV | MOV | MOV |
| 8x | SJMP | AJMP | ANL | MOVC | DIV | MOV | MOV | MOV | MOV | MOV | MOV | MOV | MOV | MOV | MOV | MOV |
| 9x | MOV | ACALL | MOV | MOVC | SUBB | SUBB | SUBB | SUBB | SUBB | SUBB | SUBB | SUBB | SUBB | SUBB | SUBB | SUBB |
| Ax | ORL | AJMP | MOV | INC | MUL | — | MOV | MOV | MOV | MOV | MOV | MOV | MOV | MOV | MOV | MOV |
| Bx | ANL | ACALL | CPL | CPL | CJNE | CJNE | CJNE | CJNE | CJNE | CJNE | CJNE | CJNE | CJNE | CJNE | CJNE | CJNE |
| Cx | PUSH | AJMP | CLR | CLR | SWAP | XCH | XCH | XCH | XCH | XCH | XCH | XCH | XCH | XCH | XCH | XCH |
| Dx | POP | ACALL | SETB | SETB | DA | DJNZ | XCHD | XCHD | DJNZ | DJNZ | DJNZ | DJNZ | DJNZ | DJNZ | DJNZ | DJNZ |
| Ex | MOVX | AJMP | MOVX | MOVX | CLR | MOV | MOV | MOV | MOV | MOV | MOV | MOV | MOV | MOV | MOV | MOV |
| Fx | MOVX | ACALL | MOVX | MOVX | CPL | MOV | MOV | MOV | MOV | MOV | MOV | MOV | MOV | MOV | MOV | MOV |

### Opcode details by group

#### Arithmetic (64 opcodes)

| Opcode | Mnemonic | Bytes | Cycles |
|---|---|---|---|
| `04` | `INC A` | 1 | 1 |
| `05` | `INC direct` | 2 | 1 |
| `06` | `INC @R0` | 1 | 1 |
| `07` | `INC @R1` | 1 | 1 |
| `08` | `INC R0` | 1 | 1 |
| `09` | `INC R1` | 1 | 1 |
| `0A` | `INC R2` | 1 | 1 |
| `0B` | `INC R3` | 1 | 1 |
| `0C` | `INC R4` | 1 | 1 |
| `0D` | `INC R5` | 1 | 1 |
| `0E` | `INC R6` | 1 | 1 |
| `0F` | `INC R7` | 1 | 1 |
| `14` | `DEC A` | 1 | 1 |
| `15` | `DEC direct` | 2 | 1 |
| `16` | `DEC @R0` | 1 | 1 |
| `17` | `DEC @R1` | 1 | 1 |
| `18` | `DEC R0` | 1 | 1 |
| `19` | `DEC R1` | 1 | 1 |
| `1A` | `DEC R2` | 1 | 1 |
| `1B` | `DEC R3` | 1 | 1 |
| `1C` | `DEC R4` | 1 | 1 |
| `1D` | `DEC R5` | 1 | 1 |
| `1E` | `DEC R6` | 1 | 1 |
| `1F` | `DEC R7` | 1 | 1 |
| `24` | `ADD A,#data` | 2 | 1 |
| `25` | `ADD A,direct` | 2 | 1 |
| `26` | `ADD A,@R0` | 1 | 1 |
| `27` | `ADD A,@R1` | 1 | 1 |
| `28` | `ADD A,R0` | 1 | 1 |
| `29` | `ADD A,R1` | 1 | 1 |
| `2A` | `ADD A,R2` | 1 | 1 |
| `2B` | `ADD A,R3` | 1 | 1 |
| `2C` | `ADD A,R4` | 1 | 1 |
| `2D` | `ADD A,R5` | 1 | 1 |
| `2E` | `ADD A,R6` | 1 | 1 |
| `2F` | `ADD A,R7` | 1 | 1 |
| `34` | `ADDC A,#data` | 2 | 1 |
| `35` | `ADDC A,direct` | 2 | 1 |
| `36` | `ADDC A,@R0` | 1 | 1 |
| `37` | `ADDC A,@R1` | 1 | 1 |
| `38` | `ADDC A,R0` | 1 | 1 |
| `39` | `ADDC A,R1` | 1 | 1 |
| `3A` | `ADDC A,R2` | 1 | 1 |
| `3B` | `ADDC A,R3` | 1 | 1 |
| `3C` | `ADDC A,R4` | 1 | 1 |
| `3D` | `ADDC A,R5` | 1 | 1 |
| `3E` | `ADDC A,R6` | 1 | 1 |
| `3F` | `ADDC A,R7` | 1 | 1 |
| `84` | `DIV AB` | 1 | 4 |
| `94` | `SUBB A,#data` | 2 | 1 |
| `95` | `SUBB A,direct` | 2 | 1 |
| `96` | `SUBB A,@R0` | 1 | 1 |
| `97` | `SUBB A,@R1` | 1 | 1 |
| `98` | `SUBB A,R0` | 1 | 1 |
| `99` | `SUBB A,R1` | 1 | 1 |
| `9A` | `SUBB A,R2` | 1 | 1 |
| `9B` | `SUBB A,R3` | 1 | 1 |
| `9C` | `SUBB A,R4` | 1 | 1 |
| `9D` | `SUBB A,R5` | 1 | 1 |
| `9E` | `SUBB A,R6` | 1 | 1 |
| `9F` | `SUBB A,R7` | 1 | 1 |
| `A3` | `INC DPTR` | 1 | 2 |
| `A4` | `MUL AB` | 1 | 4 |
| `D4` | `DA A` | 1 | 1 |

#### Logical (49 opcodes)

| Opcode | Mnemonic | Bytes | Cycles |
|---|---|---|---|
| `03` | `RR A` | 1 | 1 |
| `13` | `RRC A` | 1 | 1 |
| `23` | `RL A` | 1 | 1 |
| `33` | `RLC A` | 1 | 1 |
| `42` | `ORL direct,A` | 2 | 1 |
| `43` | `ORL direct,#data` | 3 | 2 |
| `44` | `ORL A,#data` | 2 | 1 |
| `45` | `ORL A,direct` | 2 | 1 |
| `46` | `ORL A,@R0` | 1 | 1 |
| `47` | `ORL A,@R1` | 1 | 1 |
| `48` | `ORL A,R0` | 1 | 1 |
| `49` | `ORL A,R1` | 1 | 1 |
| `4A` | `ORL A,R2` | 1 | 1 |
| `4B` | `ORL A,R3` | 1 | 1 |
| `4C` | `ORL A,R4` | 1 | 1 |
| `4D` | `ORL A,R5` | 1 | 1 |
| `4E` | `ORL A,R6` | 1 | 1 |
| `4F` | `ORL A,R7` | 1 | 1 |
| `52` | `ANL direct,A` | 2 | 1 |
| `53` | `ANL direct,#data` | 3 | 2 |
| `54` | `ANL A,#data` | 2 | 1 |
| `55` | `ANL A,direct` | 2 | 1 |
| `56` | `ANL A,@R0` | 1 | 1 |
| `57` | `ANL A,@R1` | 1 | 1 |
| `58` | `ANL A,R0` | 1 | 1 |
| `59` | `ANL A,R1` | 1 | 1 |
| `5A` | `ANL A,R2` | 1 | 1 |
| `5B` | `ANL A,R3` | 1 | 1 |
| `5C` | `ANL A,R4` | 1 | 1 |
| `5D` | `ANL A,R5` | 1 | 1 |
| `5E` | `ANL A,R6` | 1 | 1 |
| `5F` | `ANL A,R7` | 1 | 1 |
| `62` | `XRL direct,A` | 2 | 1 |
| `63` | `XRL direct,#data` | 3 | 2 |
| `64` | `XRL A,#data` | 2 | 1 |
| `65` | `XRL A,direct` | 2 | 1 |
| `66` | `XRL A,@R0` | 1 | 1 |
| `67` | `XRL A,@R1` | 1 | 1 |
| `68` | `XRL A,R0` | 1 | 1 |
| `69` | `XRL A,R1` | 1 | 1 |
| `6A` | `XRL A,R2` | 1 | 1 |
| `6B` | `XRL A,R3` | 1 | 1 |
| `6C` | `XRL A,R4` | 1 | 1 |
| `6D` | `XRL A,R5` | 1 | 1 |
| `6E` | `XRL A,R6` | 1 | 1 |
| `6F` | `XRL A,R7` | 1 | 1 |
| `C4` | `SWAP A` | 1 | 1 |
| `E4` | `CLR A` | 1 | 1 |
| `F4` | `CPL A` | 1 | 1 |

#### Data transfer (79 opcodes)

| Opcode | Mnemonic | Bytes | Cycles |
|---|---|---|---|
| `74` | `MOV A,#data` | 2 | 1 |
| `75` | `MOV direct,#data` | 3 | 2 |
| `76` | `MOV @R0,#data` | 2 | 1 |
| `77` | `MOV @R1,#data` | 2 | 1 |
| `78` | `MOV R0,#data` | 2 | 1 |
| `79` | `MOV R1,#data` | 2 | 1 |
| `7A` | `MOV R2,#data` | 2 | 1 |
| `7B` | `MOV R3,#data` | 2 | 1 |
| `7C` | `MOV R4,#data` | 2 | 1 |
| `7D` | `MOV R5,#data` | 2 | 1 |
| `7E` | `MOV R6,#data` | 2 | 1 |
| `7F` | `MOV R7,#data` | 2 | 1 |
| `83` | `MOVC A,@A+PC` | 1 | 2 |
| `85` | `MOV direct,direct` | 3 | 2 |
| `86` | `MOV direct,@R0` | 2 | 2 |
| `87` | `MOV direct,@R1` | 2 | 2 |
| `88` | `MOV direct,R0` | 2 | 2 |
| `89` | `MOV direct,R1` | 2 | 2 |
| `8A` | `MOV direct,R2` | 2 | 2 |
| `8B` | `MOV direct,R3` | 2 | 2 |
| `8C` | `MOV direct,R4` | 2 | 2 |
| `8D` | `MOV direct,R5` | 2 | 2 |
| `8E` | `MOV direct,R6` | 2 | 2 |
| `8F` | `MOV direct,R7` | 2 | 2 |
| `90` | `MOV DPTR,#data16` | 3 | 2 |
| `93` | `MOVC A,@A+DPTR` | 1 | 2 |
| `A6` | `MOV @R0,direct` | 2 | 2 |
| `A7` | `MOV @R1,direct` | 2 | 2 |
| `A8` | `MOV R0,direct` | 2 | 2 |
| `A9` | `MOV R1,direct` | 2 | 2 |
| `AA` | `MOV R2,direct` | 2 | 2 |
| `AB` | `MOV R3,direct` | 2 | 2 |
| `AC` | `MOV R4,direct` | 2 | 2 |
| `AD` | `MOV R5,direct` | 2 | 2 |
| `AE` | `MOV R6,direct` | 2 | 2 |
| `AF` | `MOV R7,direct` | 2 | 2 |
| `C0` | `PUSH direct` | 2 | 2 |
| `C5` | `XCH A,direct` | 2 | 1 |
| `C6` | `XCH A,@R0` | 1 | 1 |
| `C7` | `XCH A,@R1` | 1 | 1 |
| `C8` | `XCH A,R0` | 1 | 1 |
| `C9` | `XCH A,R1` | 1 | 1 |
| `CA` | `XCH A,R2` | 1 | 1 |
| `CB` | `XCH A,R3` | 1 | 1 |
| `CC` | `XCH A,R4` | 1 | 1 |
| `CD` | `XCH A,R5` | 1 | 1 |
| `CE` | `XCH A,R6` | 1 | 1 |
| `CF` | `XCH A,R7` | 1 | 1 |
| `D0` | `POP direct` | 2 | 2 |
| `D6` | `XCHD A,@R0` | 1 | 1 |
| `D7` | `XCHD A,@R1` | 1 | 1 |
| `E0` | `MOVX A,@DPTR` | 1 | 2 |
| `E2` | `MOVX A,@R0` | 1 | 2 |
| `E3` | `MOVX A,@R1` | 1 | 2 |
| `E5` | `MOV A,direct` | 2 | 1 |
| `E6` | `MOV A,@R0` | 1 | 1 |
| `E7` | `MOV A,@R1` | 1 | 1 |
| `E8` | `MOV A,R0` | 1 | 1 |
| `E9` | `MOV A,R1` | 1 | 1 |
| `EA` | `MOV A,R2` | 1 | 1 |
| `EB` | `MOV A,R3` | 1 | 1 |
| `EC` | `MOV A,R4` | 1 | 1 |
| `ED` | `MOV A,R5` | 1 | 1 |
| `EE` | `MOV A,R6` | 1 | 1 |
| `EF` | `MOV A,R7` | 1 | 1 |
| `F0` | `MOVX @DPTR,A` | 1 | 2 |
| `F2` | `MOVX @R0,A` | 1 | 2 |
| `F3` | `MOVX @R1,A` | 1 | 2 |
| `F5` | `MOV direct,A` | 2 | 1 |
| `F6` | `MOV @R0,A` | 1 | 1 |
| `F7` | `MOV @R1,A` | 1 | 1 |
| `F8` | `MOV R0,A` | 1 | 1 |
| `F9` | `MOV R1,A` | 1 | 1 |
| `FA` | `MOV R2,A` | 1 | 1 |
| `FB` | `MOV R3,A` | 1 | 1 |
| `FC` | `MOV R4,A` | 1 | 1 |
| `FD` | `MOV R5,A` | 1 | 1 |
| `FE` | `MOV R6,A` | 1 | 1 |
| `FF` | `MOV R7,A` | 1 | 1 |

#### Boolean (17 opcodes)

| Opcode | Mnemonic | Bytes | Cycles |
|---|---|---|---|
| `10` | `JBC bit,rel` | 3 | 2 |
| `20` | `JB bit,rel` | 3 | 2 |
| `30` | `JNB bit,rel` | 3 | 2 |
| `40` | `JC rel` | 2 | 2 |
| `50` | `JNC rel` | 2 | 2 |
| `72` | `ORL C,bit` | 2 | 2 |
| `82` | `ANL C,bit` | 2 | 2 |
| `92` | `MOV bit,C` | 2 | 2 |
| `A0` | `ORL C,/bit` | 2 | 2 |
| `A2` | `MOV C,bit` | 2 | 1 |
| `B0` | `ANL C,/bit` | 2 | 2 |
| `B2` | `CPL bit` | 2 | 1 |
| `B3` | `CPL C` | 1 | 1 |
| `C2` | `CLR bit` | 2 | 1 |
| `C3` | `CLR C` | 1 | 1 |
| `D2` | `SETB bit` | 2 | 1 |
| `D3` | `SETB C` | 1 | 1 |

#### Branch (45 opcodes)

| Opcode | Mnemonic | Bytes | Cycles |
|---|---|---|---|
| `01` | `AJMP addr11` | 2 | 2 |
| `02` | `LJMP addr16` | 3 | 2 |
| `11` | `ACALL addr11` | 2 | 2 |
| `12` | `LCALL addr16` | 3 | 2 |
| `21` | `AJMP addr11` | 2 | 2 |
| `22` | `RET` | 1 | 2 |
| `31` | `ACALL addr11` | 2 | 2 |
| `32` | `RETI` | 1 | 2 |
| `41` | `AJMP addr11` | 2 | 2 |
| `51` | `ACALL addr11` | 2 | 2 |
| `60` | `JZ rel` | 2 | 2 |
| `61` | `AJMP addr11` | 2 | 2 |
| `70` | `JNZ rel` | 2 | 2 |
| `71` | `ACALL addr11` | 2 | 2 |
| `73` | `JMP @A+DPTR` | 1 | 2 |
| `80` | `SJMP rel` | 2 | 2 |
| `81` | `AJMP addr11` | 2 | 2 |
| `91` | `ACALL addr11` | 2 | 2 |
| `A1` | `AJMP addr11` | 2 | 2 |
| `B1` | `ACALL addr11` | 2 | 2 |
| `B4` | `CJNE A,#data,rel` | 3 | 2 |
| `B5` | `CJNE A,direct,rel` | 3 | 2 |
| `B6` | `CJNE @R0,#data,rel` | 3 | 2 |
| `B7` | `CJNE @R1,#data,rel` | 3 | 2 |
| `B8` | `CJNE R0,#data,rel` | 3 | 2 |
| `B9` | `CJNE R1,#data,rel` | 3 | 2 |
| `BA` | `CJNE R2,#data,rel` | 3 | 2 |
| `BB` | `CJNE R3,#data,rel` | 3 | 2 |
| `BC` | `CJNE R4,#data,rel` | 3 | 2 |
| `BD` | `CJNE R5,#data,rel` | 3 | 2 |
| `BE` | `CJNE R6,#data,rel` | 3 | 2 |
| `BF` | `CJNE R7,#data,rel` | 3 | 2 |
| `C1` | `AJMP addr11` | 2 | 2 |
| `D1` | `ACALL addr11` | 2 | 2 |
| `D5` | `DJNZ direct,rel` | 3 | 2 |
| `D8` | `DJNZ R0,rel` | 2 | 2 |
| `D9` | `DJNZ R1,rel` | 2 | 2 |
| `DA` | `DJNZ R2,rel` | 2 | 2 |
| `DB` | `DJNZ R3,rel` | 2 | 2 |
| `DC` | `DJNZ R4,rel` | 2 | 2 |
| `DD` | `DJNZ R5,rel` | 2 | 2 |
| `DE` | `DJNZ R6,rel` | 2 | 2 |
| `DF` | `DJNZ R7,rel` | 2 | 2 |
| `E1` | `AJMP addr11` | 2 | 2 |
| `F1` | `ACALL addr11` | 2 | 2 |

#### Misc (1 opcodes)

| Opcode | Mnemonic | Bytes | Cycles |
|---|---|---|---|
| `00` | `NOP` | 1 | 1 |

#### Reserved (1 opcode)

| Opcode | Mnemonic | Bytes | Cycles |
|---|---|---|---|
| `A5` | *(undefined on the standard 8051)* | 1 | 1 (emulator policy: raise `IllegalOpcode` halt) |

## Timers 0 and 1

TMOD nibble per timer: `GATE C/T M1 M0` (Timer 1 = high nibble, Timer 0 = low nibble).

**Count enable:** `run = TRx && (!GATE || INTx_pin_high)`.

**Count source:**
- C/T=0: +1 every machine cycle.
- C/T=1: +1 on each 1→0 transition of the Tx pin, sampled once per machine cycle.

| Mode | Behaviour |
|---|---|
| 0 | 13-bit: TLx bits 4–0 are a 5-bit prescaler, THx is the 8-bit upper part. Overflow from 1FFFh to 0000h sets TFx. TLx bits 7–5 are left untouched by counting (the datasheet says to ignore them). |
| 1 | 16-bit THx:TLx. Overflow FFFFh→0000h sets TFx. |
| 2 | 8-bit TLx with auto-reload: on overflow, TLx = THx and TFx is set. |
| 3 | Timer 0 only: TL0 is an 8-bit timer/counter using TR0/GATE0/C/T0 and setting TF0. TH0 is an 8-bit **timer** (machine cycles) gated by **TR1** and setting **TF1**. Timer 1 in mode 3 holds its count. (Timer 1 may still run in modes 0–2 while Timer 0 is in mode 3, but it can no longer set TF1; we model that as "Timer 1 overflows do not set TF1 while Timer 0 is in mode 3".) |

Overflows also feed the UART's Timer 1 overflow counter (used in v2 baud-rate derivation).

## UART (mode 1 only in v1)

- **SCON** = `SM0 SM1 SM2 REN TB8 RB8 TI RI`. Mode 1 = SM0:SM1 = 01: 8-bit UART, 10-bit frame (start bit + 8 data bits LSB first + stop bit), variable baud.
- **Real baud rate in mode 1:** `(2^SMOD / 32) × Timer 1 overflow rate`. The common setup `TMOD=20h, TH1=FDh, SMOD=0` at 11.0592 MHz gives 921,600 / 3 / 32 = **9600 baud**.
- **v1 simplification (fixed baud):** writing SBUF immediately emits the byte via `onSerialTx` and starts `txCountdown = 960` machine cycles (10 bits × 96 machine cycles per bit at 9600 baud, 11.0592 MHz). When the countdown reaches 0, TI is set. A write to SBUF while a frame is in flight is still accepted; it restarts the countdown and records a warning.
- **v2 (stretch):** set TI after `10 × (32 / 2^SMOD)` Timer 1 overflows instead of a fixed count.
- **Receive:** `serialRx(byte)` from the UI. If REN=1 and RI=0, then rxBuf = byte and RI = 1; otherwise drop the byte and record a warning. (SM2 multiprocessor filtering is not modeled in mode 1 v1.)
- SBUF read returns rxBuf. TI/RI are only cleared by software.

## Interrupts (basic)

| Source | Flag | Enable | Priority bit | Vector |
|---|---|---|---|---|
| External 0 | IE0 (TCON.1) | EX0 | PX0 | 0003h |
| Timer 0 | TF0 | ET0 | PT0 | 000Bh |
| External 1 | IE1 (TCON.3) | EX1 | PX1 | 0013h |
| Timer 1 | TF1 | ET1 | PT1 | 001Bh |
| Serial | RI or TI | ES | PS | 0023h |

- Check after each instruction, unless `blockNext` is set because the last instruction was RETI or wrote IE/IP. Then wait one more instruction.
- A request is eligible if `EA && enable && flag`, and either no interrupt is in service, or the request is high priority and only a low-priority one is in service.
- Pick the highest priority level first; within a level use the fixed order in the table above.
- Vectoring: push PC (low, then high), mark the level in service, PC = vector, add 2 cycles. Clear TF0/TF1 automatically. Clear IE0/IE1 only when edge-triggered (ITx=1). Never clear RI/TI.
- RETI pops PC and clears the highest in-service level. RET does **not** clear it (a classic bug the UI can highlight).
- External pins: INT0/INT1 come from `portPins[3]` bits 2/3. Level mode: IEx = pin low. Edge mode: IEx is set on a 1→0 transition between samples.

## Public API (`src/core/index.ts`)

```ts
createCpu(opts?: { variant?: '8051' | '8052'; codeSize?: number }): Cpu
cpu.powerOn(): void
cpu.reset(): void
cpu.loadHex(text: string): { min: number; max: number }   // throws HexError
cpu.loadBinary(bytes: Uint8Array, origin?: number): void
cpu.step(): StepResult                                     // { cycles, stop?: StopReason }
cpu.run(maxCycles: number, breakpoints?: ReadonlySet<number>): RunResult
cpu.snapshot(): CpuSnapshot                                // plain JSON-safe object
cpu.setPortPins(port: 0|1|2|3, value: number): void
cpu.serialRx(byte: number): void
cpu.onSerialTx(cb: (byte: number) => void): () => void      // returns unsubscribe
disassemble(code: Uint8Array, addr: number): DisasmLine
```

## Error handling
- HEX errors carry `line` and `reason`. Code memory is untouched on failure (parse fully first, then commit).
- Illegal opcode A5h: halt with `stop: 'IllegalOpcode'` and `pc` unchanged; the UI shows a ghost warning.
- Never throw during `step()` for program behaviour; record warnings instead.

## Testing strategy
- **Unit (test-first):**
  - Table-driven tests per opcode group. Each sets an initial state, runs `step()` once and checks the expected registers, RAM, flags, PC and cycles.
  - A meta-test asserts every opcode except A5h has a handler and the `bytes`/`cycles` from this table.
- **Edge cases:**
  - ADD/SUBB flag matrix (e.g. 7Fh+01h → OV=1; 80h−01h → OV=1; 0Fh+01h → AC=1)
  - DA A after BCD adds (e.g. 0x19 + 0x28 = 0x41 → DA → 0x47)
  - MUL/DIV, including DIV by 0
  - stack wrap
  - indirect access to 80h+
  - bit addressing of 20h–2Fh and SFRs
  - AJMP across a 2 KiB page
  - `MOV direct,direct` operand order
- **Peripherals:**
  - timer overflows in all four modes, with exact cycle counts
  - UART TI timing (960 cycles)
  - interrupt vectoring and priority order
- **Golden programs:** run `examples/*.hex`.
  - `uart_boo.hex` must emit `42 4F 4F 21 0D 0A` ("BOO!\r\n") and then report `SelfLoop`.
  - `blink_p1.hex` must toggle P1.0 every 130,823 machine cycles. This number was measured in the ucsim reference simulator and matches the hand count: 1 + 255×513 + 2 = 130,818 delay cycles, plus CPL 1 + ACALL 2 + SJMP 2.
