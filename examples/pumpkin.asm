; pumpkin.asm - the pumpkin game. Candles flicker; button A counts, button B resets.
;
; Board wiring: P1 = 8 candle LEDs (lit when 1), P2 = 7-segment display (bit0=a bit1=b
;   bit2=c bit3=d bit4=e bit5=f bit6=g bit7=dot; 1 = lit), P0 = LCD data bus,
;   P3.6 = LCD RS, P3.7 = LCD E, P3.2 = button A, P3.3 = button B (pressed = 0),
;   P3.5 = buzzer.
;
; The display has one digit, so the count goes 0..9 and then wraps to 0.
; Each trip around the main loop takes about 30 ms, which also hides contact bounce.

BTN_A   BIT   P3.2
BTN_B   BIT   P3.3
HELD    BIT   20h.0          ; 1 while button A is being held down (count only once per press)

        ORG   0000h
START:  MOV   R5,#01h        ; R5 = candle pattern (never becomes 0)
        MOV   R6,#0          ; R6 = number of presses
        CLR   HELD
        ACALL SHOW

LOOP:   ; --- flicker the candles: a scrambled pattern each time ---
        MOV   A,R5
        CLR   C
        RLC   A              ; shift left ...
        JNC   NOX
        XRL   A,#1Dh         ; ... and mix in some bits when a 1 falls out
NOX:    MOV   R5,A
        MOV   P1,A

        ; --- button B: reset ---
        JB    BTN_B,CHKA     ; not pressed: skip
        MOV   R6,#0
        ACALL SHOW

        ; --- button A: count once per press ---
CHKA:   JB    BTN_A,RELEASED
        JB    HELD,WAITING   ; still the same press
        SETB  HELD
        INC   R6
        CJNE  R6,#10,COUNTED
        MOV   R6,#0          ; wrap 9 -> 0
COUNTED: ACALL SHOW
        SJMP  WAITING
RELEASED: CLR HELD
WAITING: ACALL DELAY
        SJMP  LOOP

; show R6 on the 7-segment display
SHOW:   MOV   DPTR,#DIGITS
        MOV   A,R6
        MOVC  A,@A+DPTR
        MOV   P2,A
        RET

DELAY:  MOV   R7,#60         ; about 30,000 machine cycles
D1:     MOV   R4,#250
D2:     DJNZ  R4,D2
        DJNZ  R7,D1
        RET

;        0    1    2    3    4    5    6    7    8    9
DIGITS: DB 3Fh, 06h, 5Bh, 4Fh, 66h, 6Dh, 7Dh, 07h, 7Fh, 6Fh
        END
