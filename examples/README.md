# Example programs

| File | What it does | Size |
|---|---|---|
| `blink_p1` | Toggles P1.0 forever. Toggles are 130,823 machine cycles apart. | 15 bytes |
| `counter_p2` | Writes R0 = 00h, 01h, 02h, … to P2 with a delay between steps | 18 bytes |
| `uart_boo` | Sets up UART mode 1 at 9600 baud (11.0592 MHz, Timer 1 mode 2, TH1=FDh), sends `BOO!\r\n` and stops at `SJMP $` (001Fh) | 40 bytes |

The `.asm` files use classic Intel/Keil-style syntax (`ORG`, `EQU`, `BIT`, `DB`). Each line shows its address and hand-assembled bytes in the comment.

## How the HEX files were verified (Nov 14, 2026)
1. **Hand assembly.** The bytes were assembled by hand; see the comments in each `.asm`. The `.hex` files were generated from those bytes, 16 data bytes per record with Intel checksums.
2. **Cross-check against a real assembler.** Equivalent sources were assembled with SDCC 4.4.0 `sdas8051` + `sdld` + `packihx`. The resulting HEX is byte-for-byte identical, including the checksums.
3. **Cross-check in a reference simulator.** The programs were run in SDCC's `ucsim` (`s51 -t 8051`):
   - `uart_boo` produced exactly `42 4F 4F 21 0D 0A` on the serial output and stopped at 001Fh.
   - `blink_p1` toggled P1.0 every 130,823 machine cycles.
   - `counter_p2` showed P2 counting.

The HEX files use CRLF line endings. The loader must accept both CRLF and LF.
