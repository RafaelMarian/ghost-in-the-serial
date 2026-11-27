; buzzer_tune.asm - a short spooky tune on the piezo buzzer, with candles lighting up.
;
; Board wiring: P1 = 8 candle LEDs, P2 = 7-segment display, P0 = LCD data bus,
;   P3.6 = LCD RS, P3.7 = LCD E, P3.2 / P3.3 = buttons A / B (pressed = 0),
;   P3.5 = piezo buzzer: flipping the pin back and forth makes a tone.
;
; A note = "flip the pin, wait a little, flip again". A short wait gives a high pitch,
; a long wait gives a low pitch. The table holds, per note: wait length, length of the
; note, and which candles to light. A wait length of 0 ends the tune.

BUZZ    BIT   P3.5

        ORG   0000h
START:  MOV   DPTR,#TUNE
        MOV   R2,#0          ; position in the table
NEXT:   MOV   A,R2
        MOVC  A,@A+DPTR
        JZ    ENDTUNE        ; wait length 0 = end of tune
        MOV   R3,A           ; R3 = wait length (pitch)
        INC   R2
        MOV   A,R2
        MOVC  A,@A+DPTR
        MOV   R4,A           ; R4 = how many blocks of 64 flips (note length)
        INC   R2
        MOV   A,R2
        MOVC  A,@A+DPTR
        MOV   P1,A           ; light the candles for this note
        INC   R2
BLOCK:  MOV   R5,#64
FLIP:   CPL   BUZZ           ; flip the buzzer pin
        MOV   A,R3
        MOV   R6,A
WAIT:   DJNZ  R6,WAIT        ; wait: this decides the pitch
        DJNZ  R5,FLIP
        DJNZ  R4,BLOCK
        SETB  BUZZ           ; silence between notes
        MOV   P1,#00h        ; candles out
        ACALL DELAY
        SJMP  NEXT
ENDTUNE: SETB BUZZ
        ACALL DELAY          ; rest, then play it all again
        ACALL DELAY
        SJMP  START

DELAY:  MOV   R7,#60         ; about 30,000 machine cycles
D1:     MOV   R6,#250
D2:     DJNZ  R6,D2
        DJNZ  R7,D1
        RET

;       wait, length, candles
TUNE:   DB 150, 8, 03h
        DB 120, 8, 0Ch
        DB 100, 8, 30h
        DB 130, 8, 0C0h
        DB 200, 16, 0FFh
        DB 0
        END
