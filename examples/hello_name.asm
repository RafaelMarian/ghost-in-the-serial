; hello_name.asm - "Who goes there?" The ghost asks your name and greets you.
; Type a name (up to 16 letters) in the console input and press Send.
; Shows subroutines (ACALL/RET), a buffer in RAM (30h-3Fh) and a text table in code memory.

TMOD    EQU   89h
TH1     EQU   8Dh
TL1     EQU   8Bh
SCON    EQU   98h
SBUF    EQU   99h
TR1     BIT   8Eh
RI      BIT   98h
TI      BIT   99h

        ORG   0000h
START:  MOV   TMOD,#20h
        MOV   TH1,#0FDh
        MOV   TL1,#0FDh
        MOV   SCON,#50h
        SETB  TR1
AGAIN:  MOV   DPTR,#ASK
        ACALL PUTS           ; print the question
        MOV   R0,#30h        ; R0 points at the name buffer
READ:   ACALL GETC           ; wait for a typed character
        CJNE  A,#0Dh,STORE   ; Enter (CR) ends the name
        SJMP  DONE
STORE:  MOV   @R0,A          ; keep the character in RAM
        INC   R0
        CJNE  R0,#40h,READ   ; buffer full after 16 characters
DONE:   MOV   DPTR,#HELLO
        ACALL PUTS
        MOV   R1,#30h        ; R1 walks through the stored name
SHOW:   MOV   A,R0
        CLR   C
        SUBB  A,R1           ; A = end - current
        JZ    FINISH         ; reached the end of the name
        MOV   A,@R1
        ACALL PUTC
        INC   R1
        SJMP  SHOW
FINISH: MOV   DPTR,#BANG
        ACALL PUTS
        SJMP  AGAIN

; --- subroutines ---
PUTC:   MOV   SBUF,A         ; send A
PW:     JNB   TI,PW
        CLR   TI
        RET

GETC:   JNB   RI,GETC        ; wait, then return the byte in A
        MOV   A,SBUF
        CLR   RI
        RET

PUTS:   CLR   A              ; print the zero-terminated text at DPTR
        MOVC  A,@A+DPTR
        JZ    PDONE
        ACALL PUTC
        INC   DPTR
        SJMP  PUTS
PDONE:  RET

ASK:    DB    'Who goes there? ',0
HELLO:  DB    'Hello, ',0
BANG:   DB    '! BOO!',0Dh,0Ah,0
        END
