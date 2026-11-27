; blink_p1.asm - toggle P1.0 forever ("the lantern flickers")
; Target: standard 8051. Classic Intel/Keil-style syntax.
; Hand-assembled bytes are shown on the right: ADDR  BYTES
; Each toggle takes 130,823 machine cycles: about 142 ms at 11.0592 MHz, or 131 ms at 12 MHz.

P1      EQU   90h            ; port 1 SFR; P1.0 is bit address 90h

        ORG   0000h
START:  CPL   P1.0           ; 0000  B2 90      toggle bit 90h
        ACALL DELAY          ; 0002  11 06      ACALL 0006h (page 0)
        SJMP  START          ; 0004  80 FA      0006h + (-6) = 0000h

DELAY:  MOV   R7,#0FFh       ; 0006  7F FF
D1:     MOV   R6,#0FFh       ; 0008  7E FF
D2:     DJNZ  R6,D2          ; 000A  DE FE      000Ch + (-2) = 000Ah
        DJNZ  R7,D1          ; 000C  DF FA      000Eh + (-6) = 0008h
        RET                  ; 000E  22
        END
