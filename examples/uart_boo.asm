; uart_boo.asm - print "BOO!\r\n" once on the serial port, then halt with SJMP $
; UART mode 1 (8-N-1). Timer 1 mode 2 is the baud generator.
; TH1 = FDh with SMOD=0 at 11.0592 MHz gives 9600 baud.

TMOD    EQU   89h
TH1     EQU   8Dh
TL1     EQU   8Bh
SCON    EQU   98h
SBUF    EQU   99h
TR1     BIT   8Eh            ; TCON.6
TI      BIT   99h            ; SCON.1

        ORG   0000h
START:  MOV   TMOD,#20h      ; 0000  75 89 20   Timer 1, mode 2 (8-bit auto-reload)
        MOV   TH1,#0FDh      ; 0003  75 8D FD   reload value -> 9600 baud
        MOV   TL1,#0FDh      ; 0006  75 8B FD
        MOV   SCON,#50h      ; 0009  75 98 50   mode 1, REN=1
        SETB  TR1            ; 000C  D2 8E      start Timer 1
        MOV   DPTR,#MSG      ; 000E  90 00 21
LOOP:   CLR   A              ; 0011  E4
        MOVC  A,@A+DPTR      ; 0012  93
        JZ    DONE           ; 0013  60 0A      0015h + 0Ah = 001Fh
        MOV   SBUF,A         ; 0015  F5 99
WAIT:   JNB   TI,WAIT        ; 0017  30 99 FD   001Ah + (-3) = 0017h
        CLR   TI             ; 001A  C2 99
        INC   DPTR           ; 001C  A3
        SJMP  LOOP           ; 001D  80 F2      001Fh + (-14) = 0011h
DONE:   SJMP  DONE           ; 001F  80 FE      SJMP $ -> emulator reports SelfLoop
MSG:    DB    'BOO!',0Dh,0Ah,0 ; 0021  42 4F 4F 21 0D 0A 00
        END
