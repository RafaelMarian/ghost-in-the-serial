; echo.asm - the ghost repeats whatever you type ("the echo chamber")
; Type in the console input and press Send: every character comes straight back.
; UART mode 1, 9600 baud (Timer 1 mode 2, TH1 = FDh at 11.0592 MHz).

TMOD    EQU   89h
TH1     EQU   8Dh
TL1     EQU   8Bh
SCON    EQU   98h
SBUF    EQU   99h
TR1     BIT   8Eh
RI      BIT   98h
TI      BIT   99h

        ORG   0000h
START:  MOV   TMOD,#20h      ; Timer 1, mode 2 (auto-reload)
        MOV   TH1,#0FDh      ; 9600 baud
        MOV   TL1,#0FDh
        MOV   SCON,#50h      ; serial mode 1, receiver enabled (REN=1)
        SETB  TR1            ; start the baud clock
LOOP:   JNB   RI,LOOP        ; wait until a byte has arrived
        MOV   A,SBUF         ; read it
        CLR   RI             ; ready for the next one
        MOV   SBUF,A         ; send it straight back
WAIT:   JNB   TI,WAIT        ; wait until it has been sent
        CLR   TI
        SJMP  LOOP
        END
