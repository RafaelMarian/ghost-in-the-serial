# Requirements Document: Assembler

## Introduction

The assembler is a pure TypeScript module (`src/asm/assembler.ts`, one exported function `assemble(source)`) that turns classic Intel/Keil-style 8051 assembly into machine code and Intel HEX. It is used by:
- the in-browser code editor ("Write code" and the lessons);
- the example picker, for examples that have no hand-verified `.hex`;
- the lesson runner (`src/lessons/runner.ts`);
- the MCP server (`mcp/tools.ts`).

It builds its encoding table from the emulator's `OPCODES` table (`src/core/opcodes.ts`), so the encoder and the CPU can never disagree about an instruction.

It does not need a DOM, a file system or a network. It never throws for bad user input; it returns errors with line numbers.

Glossary:
- **Skeleton:** an instruction's mnemonic plus the shape of each operand, for example `MOV A,#` or `MOV X,X`. Each skeleton maps to exactly one opcode.
- **Pass 1:** walks the parsed lines, assigns addresses and defines labels and equates.
- **Pass 2:** encodes every instruction and data line using the symbols from pass 1.
- **Page:** a 2 KB block of code memory (the upper 5 bits of the address). AJMP and ACALL can only reach targets inside the page of the next instruction.

## Requirements

### Requirement 1: Source lines, labels and comments

**User Story:** As a learner, I want to write assembly the way the textbooks do, so that listings from books work with little change.

#### Acceptance Criteria
1. WHEN a line contains `;`, THE SYSTEM SHALL ignore everything from the `;` to the end of the line, except when the `;` is inside a quoted character or string.
2. WHEN a line starts with `name:`, THE SYSTEM SHALL define `name` as the address of the next item. A line MAY carry several labels in a row, and a label MAY stand on its own line.
3. THE SYSTEM SHALL treat mnemonics, directives, register names and symbol names as case-insensitive. Symbol names SHALL be stored in upper case.
4. WHEN the line `END` is reached, THE SYSTEM SHALL stop assembling and ignore everything after it.
5. WHEN a line cannot be understood, THE SYSTEM SHALL report an error for that line (Requirement 8) and continue with the next line.
6. THE SYSTEM SHALL accept both LF and CRLF line endings.

### Requirement 2: Numbers, expressions and symbols

**User Story:** As a learner, I want to write numbers and small calculations in the formats I know, so that I do not have to convert by hand.

#### Acceptance Criteria
1. THE SYSTEM SHALL accept these number forms: decimal (`10`, `10d`), hexadecimal (`20h`, `0FDh`, `0x20`), binary (`1010b`) and octal (`17o`, `17q`). A hexadecimal number written with an `h` suffix MUST start with a digit.
2. THE SYSTEM SHALL accept a one-character literal in quotes (`'A'`, `"A"`) as its ASCII code.
3. THE SYSTEM SHALL evaluate the operators `+ - * / % & | ^ << >>`, the unary operators `- + ~`, parentheses, `HIGH(x)` (bits 15-8) and `LOW(x)` (bits 7-0), with C-like precedence: `|` lowest, then `^`, `&`, shifts, `+ -`, and `* / %` highest.
4. WHEN `$` appears in an expression, THE SYSTEM SHALL use the address of the current line.
5. WHEN an expression divides by zero, uses an undefined symbol or has unbalanced parentheses, THE SYSTEM SHALL report an error naming the problem.
6. THE SYSTEM SHALL predefine every SFR name from `SFR_NAMES` (for example `P1`, `TMOD`, `SBUF`) and every bit name from `BIT` (for example `TR1`, `TI`, `CY`) from `src/core/index.ts`.
7. WHEN a user symbol is defined twice, THE SYSTEM SHALL report "already defined" on the second definition.
8. WHEN a user symbol has the same name as a predefined SFR or bit name, THE SYSTEM SHALL let the user definition replace the predefined value from then on (only a second *user* definition is an error).

### Requirement 3: Directives

**User Story:** As a learner, I want the usual directives, so that I can place code, name constants and store text.

#### Acceptance Criteria
1. WHEN `ORG expr` is read, THE SYSTEM SHALL set the location counter to the value, which MUST be 0000h-FFFFh. The default start address SHALL be 0000h.
2. WHEN `name EQU expr` is read (also `BIT`, `DATA`, `IDATA`, `XDATA`, `CODE` in the same position), THE SYSTEM SHALL define `name` as the value. No segment checking is done; the five extra words are plain aliases of EQU.
3. WHEN `DB` is read, THE SYSTEM SHALL emit one byte per expression (value masked to 8 bits). A quoted string of any length other than 1 SHALL emit one byte per character.
4. WHEN `DW` is read, THE SYSTEM SHALL emit two bytes per expression, **high byte first** (big-endian, as on the 8051).
5. WHEN `DS expr` is read, THE SYSTEM SHALL advance the location counter by `expr` bytes and emit that many 00h bytes. A negative size SHALL be an error.
6. THE SYSTEM SHALL need no `END` line: end of input ends the program.

### Requirement 4: Instruction encoding

**User Story:** As a learner, I want every real 8051 instruction to assemble to the bytes the datasheet gives, so that programs match what real tools produce.

#### Acceptance Criteria
1. WHEN an instruction's mnemonic and operand shapes match an entry of the opcode table, THE SYSTEM SHALL emit that opcode followed by its operand bytes. The set of recognised forms SHALL be exactly the distinct instruction templates in `OPCODES` (A5h has none).
2. WHEN the source says `MOV dst,src` with two direct operands, THE SYSTEM SHALL emit opcode 85h followed by the **source** byte and then the **destination** byte.
3. WHEN the operand is `#expr`, THE SYSTEM SHALL accept a value in -128..255 and emit its low 8 bits. For `#data16` and 16-bit addresses the value SHALL be 0..FFFFh and be emitted high byte first.
4. WHEN a direct address or bit address is outside 0..255, THE SYSTEM SHALL report an out-of-range error.
5. WHEN the source says `JMP label` or `CALL label` (a target, not `@A+DPTR`), THE SYSTEM SHALL assemble LJMP or LCALL.
6. WHEN no table entry matches, THE SYSTEM SHALL report that `'<mnemonic> <operands>'` is not a valid 8051 instruction form.
7. THE SYSTEM SHALL decide the size of an instruction from its skeleton alone, so that forward references never change an instruction's length.

### Requirement 5: Bit syntax

**User Story:** As a learner, I want to write `P1.0` and `ACC.7` instead of bit numbers, so that code reads like the datasheet.

#### Acceptance Criteria
1. WHEN `X.n` is written (n = 0-7), THE SYSTEM SHALL compute a bit address: for X in 20h-2Fh it is `(X - 20h) * 8 + n`; for an SFR address that is a multiple of 8 (80h, 88h, ... F8h) it is `X + n`.
2. WHEN X is neither in 20h-2Fh nor a multiple-of-8 SFR address, THE SYSTEM SHALL report that the address is not bit-addressable.
3. WHEN n is outside 0-7, THE SYSTEM SHALL report "bit number n must be 0-7".
4. THE SYSTEM SHALL accept `X.n` where X is a number, a symbol or a predefined name (`P1.0`, `ACC.7`, `20h.3`, `FLAG.0` where `FLAG EQU 21h`).
5. WHEN an operand starts with `/` (as in `ANL C,/bit`), THE SYSTEM SHALL evaluate the rest as a bit address and select the complemented-bit form.

### Requirement 6: Relative jumps and the AJMP/ACALL page rule

**User Story:** As a learner, I want a clear message when a jump cannot reach its target, so that I know to use LJMP or LCALL.

#### Acceptance Criteria
1. WHEN a relative jump (SJMP, JZ, JNZ, JC, JNC, JB, JNB, JBC, CJNE, DJNZ) targets an address, THE SYSTEM SHALL encode the offset `target - (address of the next instruction)` as a signed byte.
2. WHEN the offset is outside -128..127, THE SYSTEM SHALL report an error that names the distance and suggests LJMP.
3. WHEN AJMP or ACALL targets an address, THE SYSTEM SHALL put bits 10-8 of the target into bits 7-5 of the opcode and bits 7-0 into the operand byte.
4. WHEN the target is not in the same 2 KB page as the address of the next instruction (`(target & F800h) != (next & F800h)`), THE SYSTEM SHALL report that the target is in a different page and suggest LJMP or LCALL.

### Requirement 7: Two passes and forward references

**User Story:** As a learner, I want to jump to labels defined further down, so that I can write programs top to bottom.

#### Acceptance Criteria
1. WHEN a label is used before it is defined in an instruction operand, `DB` or `DW`, THE SYSTEM SHALL resolve it in pass 2.
2. WHEN `ORG`, `EQU` or `DS` uses a symbol that is defined later in the file, THE SYSTEM SHALL report an undefined-symbol error, because those lines are evaluated in pass 1.
3. WHEN two items would write to the same address (for example overlapping `ORG` blocks), THE SYSTEM SHALL report that the address is written twice.
4. WHEN code would run past FFFFh, THE SYSTEM SHALL report an error.

### Requirement 8: Error reporting

**User Story:** As a learner, I want the assembler to tell me which line is wrong and why, so that I can fix it.

#### Acceptance Criteria
1. WHEN any error occurs, THE SYSTEM SHALL return `ok: false` and an `errors` array of `{ line, message }`, with 1-based line numbers.
2. THE SYSTEM SHALL report at most one error per source line, and SHALL sort the errors by line number.
3. WHEN there is at least one error, THE SYSTEM SHALL return an empty `hex` string.
4. THE SYSTEM SHALL keep assembling after an error, so that one run reports every faulty line.
5. THE SYSTEM SHALL NOT throw an exception for any source text, including empty text.
6. THE messages SHALL be plain English and name the offending token, symbol or distance.

### Requirement 9: Listing, symbols and address range

**User Story:** As the UI, I want to know which source line produced which bytes, so that I can highlight the running line.

#### Acceptance Criteria
1. THE SYSTEM SHALL return a `listing` of `{ line, addr, bytes }` for every line that produced bytes, in source order.
2. THE SYSTEM SHALL return `symbols` as a map of upper-case names to values (including predefined ones).
3. THE SYSTEM SHALL return `min` and `max`, the lowest and highest address written, or 0 and 0 when nothing was assembled.

### Requirement 10: Intel HEX output

**User Story:** As a user, I want to download a `.hex` file that any 8051 tool can load, so that my work leaves the browser.

#### Acceptance Criteria
1. WHEN assembly succeeds, THE SYSTEM SHALL return Intel HEX text made of data records (type 00) of at most 16 bytes, followed by the end-of-file record `:00000001FF`.
2. FOR every record, THE SYSTEM SHALL write the checksum so that the sum of all record bytes (count, address, type, data, checksum) is 0 modulo 256.
3. WHEN there are gaps between written areas, THE SYSTEM SHALL start a new record at the start of each contiguous run and SHALL NOT emit the gap bytes.
4. THE SYSTEM SHALL use CRLF line endings and end the text with a line ending, like the bundled `.hex` files.
5. THE output SHALL load with `cpu.loadHex()` and give the same bytes back at the same addresses.
6. Property: for any data bytes and origin, the assembled HEX has valid record lengths, valid checksums, the EOF record last, the right total data length, and loads back identically. (`tests/pbt/pbt.test.ts`, "PBT: HEX round trip")

### Requirement 11: Agreement with the disassembler

**User Story:** As the maintainer, I want proof that the assembler and the disassembler describe the same instruction set, so that neither can drift.

#### Acceptance Criteria
1. THE SYSTEM SHALL have exactly one encoding per distinct instruction template in `OPCODES`. (`tests/asm/assembler.test.ts`, "has exactly one encoding per distinct instruction form")
2. Property: for each of the 255 defined opcodes, any two operand bytes and any origin address between 0200h and FD00h, assembling the disassembly text of the instruction gives no errors and the same bytes. (`tests/pbt/pbt.test.ts`, "PBT: assembler <-> disassembler round trip", 20 runs per opcode)

### Requirement 12: Verified examples and integration

**User Story:** As a judge, I want the assembler to reproduce the examples that were cross-checked against a real toolchain, so that I can trust it.

#### Acceptance Criteria
1. WHEN `examples/blink_p1.asm`, `examples/counter_p2.asm` and `examples/uart_boo.asm` are assembled, THE SYSTEM SHALL produce HEX text identical, byte for byte (ignoring line-ending style), to the committed `.hex` files verified with SDCC and ucsim. (`tests/asm/assembler.test.ts`, example test, not a property test)
2. WHEN any example listed in `examples/index.json` is assembled, THE SYSTEM SHALL report no errors. (`tests/asm/examples.test.ts`)
3. WHEN assembled output is loaded into the emulator and run, THE SYSTEM SHALL behave as the source says. (`tests/asm/assembler.test.ts`, "assembled output loads and runs in the emulator")
4. THE module SHALL import only from `src/core/index.ts` and SHALL NOT use the DOM.
