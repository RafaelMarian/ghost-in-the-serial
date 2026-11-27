; lcd_hello.asm - "HAPPY KIROWEEN": text on the haunted 16x2 LCD, with a custom ghost.
;
; Board wiring: P1 = 8 candle LEDs, P2 = 7-segment display, P0 = LCD data bus D0-D7,
;   P3.6 = LCD RS (0 = command, 1 = data), P3.7 = LCD E (the LCD reads P0 when E falls 1 -> 0),
;   P3.2 / P3.3 = buttons A / B (pressed = 0), P3.5 = buzzer.
;
; To send a byte to the LCD: put it on P0, set RS (command or data), raise E, then drop E.

LCD_RS  BIT   P3.6
LCD_E   BIT   P3.7

        ORG   0000h
START:  CLR   LCD_E          ; E starts low
        MOV   A,#38h         ; function set: 8-bit bus, 2 lines
        ACALL LCD_CMD
        MOV   A,#0Ch         ; display on, no cursor
        ACALL LCD_CMD
        MOV   A,#06h         ; entry mode: the cursor moves right after each letter
        ACALL LCD_CMD
        MOV   A,#01h         ; clear the screen
        ACALL LCD_CMD

        ; --- teach the LCD a new letter: custom character 0 = a little ghost ---
        MOV   A,#40h         ; "set CGRAM address 0": the next 8 data bytes draw character 0
        ACALL LCD_CMD
        MOV   DPTR,#GHOST
        MOV   R2,#0          ; row counter
DRAW:   MOV   A,R2
        MOVC  A,@A+DPTR      ; read one row of the picture from the table
        ACALL LCD_DATA
        INC   R2
        CJNE  R2,#8,DRAW

        ; --- line 1 ---
        MOV   A,#80h         ; "set DDRAM address 00h" = first column of line 1
        ACALL LCD_CMD
        MOV   DPTR,#LINE1
        ACALL PUTS

        ; --- line 2: ghost, " BOO! ", ghost (starting at column 4) ---
        MOV   A,#0C4h        ; line 2 starts at 40h; 0C0h + 4
        ACALL LCD_CMD
        MOV   A,#0           ; character code 0 = our custom ghost
        ACALL LCD_DATA
        MOV   DPTR,#LINE2
        ACALL PUTS
        MOV   A,#0
        ACALL LCD_DATA
DONE:   SJMP  DONE           ; nothing more to do

; --- send command byte in A ---
LCD_CMD: CLR  LCD_RS         ; RS = 0: this byte is a command
        SJMP  LCD_OUT
; --- send data (a character) in A ---
LCD_DATA: SETB LCD_RS        ; RS = 1: this byte is a character
LCD_OUT: MOV  P0,A           ; put the byte on the data bus
        SETB  LCD_E          ; raise E ...
        CLR   LCD_E          ; ... and drop it: the LCD takes the byte now
        RET

; --- print the zero-terminated text at DPTR ---
PUTS:   CLR   A
        MOVC  A,@A+DPTR
        JZ    PDONE
        ACALL LCD_DATA
        INC   DPTR
        SJMP  PUTS
PDONE:  RET

LINE1:  DB    'HAPPY KIROWEEN',0
LINE2:  DB    ' BOO! ',0
; the ghost, 5 pixels wide, 8 rows (1 = dark pixel)
GHOST:  DB    0Eh,1Fh,15h,1Fh,1Fh,1Fh,15h,00h
        END
