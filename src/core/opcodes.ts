// 255-entry opcode table (all defined 8051 opcodes; A5h is reserved).
// Data-driven: mnemonic template, byte length, machine cycles and operand kinds.
// The executor (exec.ts) and the disassembler (disasm.ts) both read this table.

/**
 * Operand kinds, listed in instruction byte order:
 * direct = 8-bit direct address, imm = 8-bit immediate, imm16 = 16-bit immediate,
 * bit = bit address, rel = signed offset, addr16 = absolute 16-bit, addr11 = 11-bit page address.
 */
export type OperandKind = 'direct' | 'imm' | 'imm16' | 'bit' | 'rel' | 'addr16' | 'addr11';

export interface OpInfo {
  op: number;
  /** Text with `$0`, `$1` standing for operands in byte order (`MOV direct,direct` swaps them). */
  template: string;
  bytes: number;
  cycles: number;
  kinds: readonly OperandKind[];
}

const table: (OpInfo | undefined)[] = new Array<OpInfo | undefined>(256).fill(undefined);

function def(op: number, template: string, bytes: number, cycles: number, kinds: OperandKind[] = []): void {
  table[op] = { op, template, bytes, cycles, kinds };
}

/** Forms at x4..xF: A,#data / A,direct / A,@R0 / A,@R1 / A,R0..R7. */
function accForms(hi: number, name: string, cycles = 1): void {
  const b = hi << 4;
  def(b | 0x4, `${name} A,#$0`, 2, cycles, ['imm']);
  def(b | 0x5, `${name} A,$0`, 2, cycles, ['direct']);
  def(b | 0x6, `${name} A,@R0`, 1, cycles);
  def(b | 0x7, `${name} A,@R1`, 1, cycles);
  for (let n = 0; n < 8; n++) def(b | (0x8 + n), `${name} A,R${n}`, 1, cycles);
}

/** INC / DEC forms. */
function incDec(hi: number, name: string): void {
  const b = hi << 4;
  def(b | 0x4, `${name} A`, 1, 1);
  def(b | 0x5, `${name} $0`, 2, 1, ['direct']);
  def(b | 0x6, `${name} @R0`, 1, 1);
  def(b | 0x7, `${name} @R1`, 1, 1);
  for (let n = 0; n < 8; n++) def(b | (0x8 + n), `${name} R${n}`, 1, 1);
}

// Arithmetic
incDec(0x0, 'INC');
incDec(0x1, 'DEC');
accForms(0x2, 'ADD');
accForms(0x3, 'ADDC');
accForms(0x9, 'SUBB');
def(0xa3, 'INC DPTR', 1, 2);
def(0xa4, 'MUL AB', 1, 4);
def(0x84, 'DIV AB', 1, 4);
def(0xd4, 'DA A', 1, 1);

// Logical
accForms(0x4, 'ORL');
accForms(0x5, 'ANL');
accForms(0x6, 'XRL');
for (const [hi, name] of [[0x4, 'ORL'], [0x5, 'ANL'], [0x6, 'XRL']] as const) {
  def((hi << 4) | 0x2, `${name} $0,A`, 2, 1, ['direct']);
  def((hi << 4) | 0x3, `${name} $0,#$1`, 3, 2, ['direct', 'imm']);
}
def(0x03, 'RR A', 1, 1);
def(0x13, 'RRC A', 1, 1);
def(0x23, 'RL A', 1, 1);
def(0x33, 'RLC A', 1, 1);
def(0xc4, 'SWAP A', 1, 1);
def(0xe4, 'CLR A', 1, 1);
def(0xf4, 'CPL A', 1, 1);

// Data transfer
def(0x74, 'MOV A,#$0', 2, 1, ['imm']);
def(0x75, 'MOV $0,#$1', 3, 2, ['direct', 'imm']);
def(0x76, 'MOV @R0,#$0', 2, 1, ['imm']);
def(0x77, 'MOV @R1,#$0', 2, 1, ['imm']);
def(0x85, 'MOV $1,$0', 3, 2, ['direct', 'direct']); // encoded: src, dst
def(0x86, 'MOV $0,@R0', 2, 2, ['direct']);
def(0x87, 'MOV $0,@R1', 2, 2, ['direct']);
def(0x90, 'MOV DPTR,#$0', 3, 2, ['imm16']);
def(0xa6, 'MOV @R0,$0', 2, 2, ['direct']);
def(0xa7, 'MOV @R1,$0', 2, 2, ['direct']);
def(0xe5, 'MOV A,$0', 2, 1, ['direct']);
def(0xe6, 'MOV A,@R0', 1, 1);
def(0xe7, 'MOV A,@R1', 1, 1);
def(0xf5, 'MOV $0,A', 2, 1, ['direct']);
def(0xf6, 'MOV @R0,A', 1, 1);
def(0xf7, 'MOV @R1,A', 1, 1);
for (let n = 0; n < 8; n++) {
  def(0x78 + n, `MOV R${n},#$0`, 2, 1, ['imm']);
  def(0x88 + n, `MOV $0,R${n}`, 2, 2, ['direct']);
  def(0xa8 + n, `MOV R${n},$0`, 2, 2, ['direct']);
  def(0xe8 + n, `MOV A,R${n}`, 1, 1);
  def(0xf8 + n, `MOV R${n},A`, 1, 1);
  def(0xc8 + n, `XCH A,R${n}`, 1, 1);
}
def(0x83, 'MOVC A,@A+PC', 1, 2);
def(0x93, 'MOVC A,@A+DPTR', 1, 2);
def(0xe0, 'MOVX A,@DPTR', 1, 2);
def(0xe2, 'MOVX A,@R0', 1, 2);
def(0xe3, 'MOVX A,@R1', 1, 2);
def(0xf0, 'MOVX @DPTR,A', 1, 2);
def(0xf2, 'MOVX @R0,A', 1, 2);
def(0xf3, 'MOVX @R1,A', 1, 2);
def(0xc0, 'PUSH $0', 2, 2, ['direct']);
def(0xd0, 'POP $0', 2, 2, ['direct']);
def(0xc5, 'XCH A,$0', 2, 1, ['direct']);
def(0xc6, 'XCH A,@R0', 1, 1);
def(0xc7, 'XCH A,@R1', 1, 1);
def(0xd6, 'XCHD A,@R0', 1, 1);
def(0xd7, 'XCHD A,@R1', 1, 1);

// Boolean
def(0x10, 'JBC $0,$1', 3, 2, ['bit', 'rel']);
def(0x20, 'JB $0,$1', 3, 2, ['bit', 'rel']);
def(0x30, 'JNB $0,$1', 3, 2, ['bit', 'rel']);
def(0x40, 'JC $0', 2, 2, ['rel']);
def(0x50, 'JNC $0', 2, 2, ['rel']);
def(0x72, 'ORL C,$0', 2, 2, ['bit']);
def(0x82, 'ANL C,$0', 2, 2, ['bit']);
def(0x92, 'MOV $0,C', 2, 2, ['bit']);
def(0xa0, 'ORL C,/$0', 2, 2, ['bit']);
def(0xa2, 'MOV C,$0', 2, 1, ['bit']);
def(0xb0, 'ANL C,/$0', 2, 2, ['bit']);
def(0xb2, 'CPL $0', 2, 1, ['bit']);
def(0xb3, 'CPL C', 1, 1);
def(0xc2, 'CLR $0', 2, 1, ['bit']);
def(0xc3, 'CLR C', 1, 1);
def(0xd2, 'SETB $0', 2, 1, ['bit']);
def(0xd3, 'SETB C', 1, 1);

// Branch
for (let hi = 0; hi < 16; hi++) {
  def((hi << 4) | 0x1, `${hi % 2 === 0 ? 'AJMP' : 'ACALL'} $0`, 2, 2, ['addr11']);
}
def(0x02, 'LJMP $0', 3, 2, ['addr16']);
def(0x12, 'LCALL $0', 3, 2, ['addr16']);
def(0x22, 'RET', 1, 2);
def(0x32, 'RETI', 1, 2);
def(0x60, 'JZ $0', 2, 2, ['rel']);
def(0x70, 'JNZ $0', 2, 2, ['rel']);
def(0x73, 'JMP @A+DPTR', 1, 2);
def(0x80, 'SJMP $0', 2, 2, ['rel']);
def(0xb4, 'CJNE A,#$0,$1', 3, 2, ['imm', 'rel']);
def(0xb5, 'CJNE A,$0,$1', 3, 2, ['direct', 'rel']);
def(0xb6, 'CJNE @R0,#$0,$1', 3, 2, ['imm', 'rel']);
def(0xb7, 'CJNE @R1,#$0,$1', 3, 2, ['imm', 'rel']);
for (let n = 0; n < 8; n++) {
  def(0xb8 + n, `CJNE R${n},#$0,$1`, 3, 2, ['imm', 'rel']);
  def(0xd8 + n, `DJNZ R${n},$0`, 2, 2, ['rel']);
}
def(0xd5, 'DJNZ $0,$1', 3, 2, ['direct', 'rel']);

// Misc
def(0x00, 'NOP', 1, 1);

export const OPCODES: readonly (OpInfo | undefined)[] = table;
