; counter_p2.asm - binary counter on P2 ("counting the souls")
; R0 counts 00h..FFh and wraps; each value is shown on P2.

P2      EQU   0A0h

        ORG   0000h
START:  MOV   R0,#00h        ; 0000  78 00
LOOP:   MOV   P2,R0          ; 0002  88 A0      MOV direct,R0
        INC   R0             ; 0004  08
        ACALL DELAY          ; 0005  11 09      ACALL 0009h
        SJMP  LOOP           ; 0007  80 F9      0009h + (-7) = 0002h

DELAY:  MOV   R7,#0FFh       ; 0009  7F FF
D1:     MOV   R6,#0FFh       ; 000B  7E FF
D2:     DJNZ  R6,D2          ; 000D  DE FE
        DJNZ  R7,D1          ; 000F  DF FA      0011h + (-6) = 000Bh
        RET                  ; 0011  22
        END
