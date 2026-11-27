; seven_seg.asm - countdown 9 8 7 ... 0 on the 7-segment display, then "-", then again.
;
; Board wiring: P1 = 8 candle LEDs, P2 = 7-segment display (bit0=a bit1=b bit2=c bit3=d
;   bit4=e bit5=f bit6=g bit7=dot; 1 = segment lit), P0 = LCD data bus, P3.6 = LCD RS,
;   P3.7 = LCD E, P3.2 / P3.3 = buttons A / B (pressed = 0), P3.5 = buzzer.
;
; A table in code memory says which segments make each digit; MOVC looks them up.

        ORG   0000h
START:  MOV   R2,#9          ; start counting at 9
SHOW:   MOV   DPTR,#DIGITS
        MOV   A,R2           ; A = the digit we want
        MOVC  A,@A+DPTR      ; A = the segment pattern for it
        MOV   P2,A           ; light the segments
        ACALL DELAY
        MOV   A,R2
        JZ    DASH           ; reached 0? show the dash
        DEC   R2
        SJMP  SHOW
DASH:   MOV   P2,#40h        ; only segment g: a minus sign
        ACALL DELAY
        SJMP  START          ; and start over

DELAY:  MOV   R7,#0FFh       ; about 130,000 machine cycles
D1:     MOV   R6,#0FFh
D2:     DJNZ  R6,D2
        DJNZ  R7,D1
        RET

;        0    1    2    3    4    5    6    7    8    9
DIGITS: DB 3Fh, 06h, 5Bh, 4Fh, 66h, 6Dh, 7Dh, 07h, 7Fh, 6Fh
        END
