# Design Document: Assembler

## Overview

`src/asm/assembler.ts` is a single-file, two-pass assembler. The only import is `../core/index` (`OPCODES`, `SFR_NAMES`, `BIT`, and the `OpInfo`/`OperandKind` types). That import is the key design decision: every instruction form is derived from the emulator's opcode table at module load, so there is no second hand-written table that could disagree with the CPU or the disassembler.

```mermaid
flowchart LR
  SRC[source text] --> PARSE[parseLine per line]
  PARSE -->|items + labels| P1[Pass 1: addresses, EQU, labels]
  P1 -->|symbol table, item sizes| P2[Pass 2: encode + emit]
  OPC[OPCODES in src/core/opcodes.ts] -->|BY_SKELETON map| P1
  OPC --> P2
  P2 --> IMG[64 KiB image + used map]
  IMG --> HEX[Intel HEX writer]
  P2 --> LST[listing]
  HEX --> RES[AsmResult]
  LST --> RES
  P1 --> RES
```

Errors from any stage are collected per line (`fail(line, e)`), so assembly continues after an error and the UI can show every bad line at once.

## Public API

```ts
// src/asm/assembler.ts
export interface AsmError { line: number; message: string }          // line is 1-based
export interface ListingEntry { line: number; addr: number; bytes: number[] }
export interface AsmResult {
  ok: boolean;
  errors: AsmError[];          // sorted by line, at most one per line
  listing: ListingEntry[];     // source order
  hex: string;                 // '' when errors.length > 0
  min: number; max: number;    // written address range (0/0 if nothing)
  symbols: Map<string, number>; // upper-case names, includes SFR and bit names
}
export function assemble(source: string): AsmResult;
export function skeletonCount(): number;   // test hook: number of distinct instruction forms
```

## Instruction table (skeletons)

At load time, for each `OpInfo` in `OPCODES` the template (for example `MOV $1,$0`, `MOV A,#$0`, `ANL C,/$0`) is reduced to a *skeleton* string:

| Template text | Skeleton |
|---|---|
| `#$0` | `#` |
| `/$0` | `/X` |
| `$0`, `$1` | `X` |
| literal operands (`A`, `C`, `AB`, `DPTR`, `R0`-`R7`, `@R0`, `@R1`, `@A+DPTR`, `@A+PC`, `@DPTR`) | kept as is |

`BY_SKELETON: Map<string, Encoding>` stores `{ info, slots }`. `slots[i]` is the placeholder number the i-th source operand fills, or -1 for a literal operand. This is how `MOV $1,$0` (opcode 85h) emits the source byte first: the source operand fills placeholder `$0`, the destination fills `$1`, and `info.kinds` lists the bytes in encoded order.

AJMP and ACALL each appear 8 times in the table (page bits in the opcode). Only the first entry is kept; `encode()` rewrites the opcode's top three bits from the target address.

Operand matching (`operandSkeleton`): a literal (after removing spaces and upper-casing) wins; otherwise `#...` is `#`, `/...` is `/X`, anything else is `X`. `JMP` and `CALL` fall back to the `LJMP`/`LCALL` skeletons when no `JMP`/`CALL` form matches (so `JMP @A+DPTR` still works).

## Parsing

- `stripComment` respects quotes. `splitOperands` splits on commas outside quotes and parentheses.
- `parseLine` peels off any number of `name:` labels, then recognises, in order: an equate line `name EQU|BIT|DATA|IDATA|XDATA|CODE expr`, the directives `ORG END DS DB DW`, and finally treats the first word as a mnemonic.
- Items are `org | ds | end | equ | db | dw | insn`. Labels are remembered with the index of the item they precede, so a label at the end of the file is defined at the final location counter.

## Expressions

`tokenize` produces `num | id | op | str` tokens. `evaluate(src, ctx)` is a precedence-climbing parser:

```
precedence: |(1) ^(2) &(3) <<,>>(4) +,-(5) *,/,%(6)
primary   : number | 'c' | symbol | $ | ( expr ) | -x | +x | ~x | HIGH(expr) | LOW(expr)
postfix   : primary '.' number   -> bitAddress(base, n)
```

`bitAddress(base, n)`: base < 80h must be 20h-2Fh and gives `(base-20h)*8+n`; base >= 80h must be a multiple of 8 and gives `base+n`. Division truncates toward zero.

## Passes

**Pass 1** walks the items once, keeping a location counter `loc`:
- defines labels at `loc` (via `labelsByIndex`);
- `ORG`, `EQU`, `DS` are evaluated now (so they cannot use later symbols);
- sizes `DB` (strings count their characters), `DW` (2 per value) and instructions (`info.bytes`, from the skeleton);
- stops at `END`.

**Pass 2** re-walks the items up to `END`, evaluates every expression with all symbols known, and calls `emit()`. `emit()` writes into a 64 KiB `image` and a `used` bitmap, and throws if an address is already used ("written twice") or the code passes FFFFh.

`encode(enc, operands, addr, ctx)` handles each operand kind from `OpInfo.kinds`:

| Kind | Rule |
|---|---|
| `direct`, `bit` | 0..255 |
| `imm` | -128..255, low 8 bits emitted |
| `imm16`, `addr16` | 0..FFFFh, high byte first |
| `rel` | `offset = target - (addr + bytes)`, must be -128..127 |
| `addr11` | `(target & F800h) == (next & F800h)`; opcode \|= `((target >> 8) & 7) << 5` |

## Intel HEX writer

Contiguous runs of `used` bytes become records of up to 16 bytes: `:` + count + address + `00` + data + checksum where `checksum = (0x100 - sum(bytes)) & 0xFF`. The text ends with `:00000001FF` and every line ends with CRLF. No extended-address records are written (the image is 64 KiB).

## Error handling

- All user-facing failures are `AsmFail` exceptions caught at line level and stored by `fail(line, e)`. Only the first error per line is kept.
- An unexpected non-`AsmFail` exception is converted to `String(e)` as the message, so `assemble()` still does not throw.
- `errors` is sorted by line at the end. `hex` stays `''` when any error exists. `listing` and `symbols` are still returned so the UI can use partial results.

## Consumers

| Consumer | File | Uses |
|---|---|---|
| Code editor, "Assemble & Load" | `src/main.ts` | `ok`, `errors` (click on an error selects the line), `hex`, `listing`, Download .hex |
| Example loader | `src/ui/examples.ts` | assembles examples that have no `.hex`; `listing` for current-line highlight |
| Lesson runner | `src/lessons/runner.ts` | `assemble()` then `loadHex()` |
| MCP tools | `mcp/tools.ts` | `assemble_8051` and the `source` argument of run/trace/disassemble |

## Testing strategy

| File | What it checks |
|---|---|
| `tests/asm/assembler.test.ts` | the three verified examples reproduce byte for byte; one encoding per instruction form (`skeletonCount()` equals the number of distinct templates); expressions, `HIGH`/`LOW`, character literals, binary numbers, bit syntax, `MOV direct,direct` operand order, `JMP`/`CALL` aliases; forward references, EQU, DB strings, DW, DS; AJMP page bits and page error; error messages with line numbers and no HEX; assembled code runs in the emulator |
| `tests/asm/examples.test.ts` | every entry of `examples/index.json` has its `.asm` and `.c` files and assembles cleanly; golden runs of the serial and hardware examples |
| `tests/pbt/pbt.test.ts` | **property:** assemble(disassemble(x)) equals x for all 255 opcodes with random operands and origins (fast-check, 20 runs per opcode); **property:** HEX round trip (record lengths, checksums, EOF record, data length, `loadHex` gives the bytes back) |

The hook `.kiro/hooks/pbt-on-core-change.json` re-runs `tests/pbt` whenever a file in `src/core` or `src/asm` is saved, and `.kiro/hooks/examples-on-save.json` re-assembles every example when an example changes.

## Known simplifications

- No macros, conditional assembly, `INCLUDE`, segments (`CSEG`, `DSEG`), `USING`, linker or relocation.
- `BIT`, `DATA`, `IDATA`, `XDATA` and `CODE` are aliases of `EQU`; the assembler does not check which memory space a symbol belongs to.
- `JMP label` and `CALL label` are always the long forms (no automatic short-jump optimisation).
- No column numbers in errors; one error per line.
- HEX output has no extended-address records and writes only the 64 KiB code space.
