; shout.asm - the ghost SHOUTS: everything you type comes back in CAPITAL LETTERS
; Letters a-z are turned into A-Z by clearing bit 5 (a = 61h, A = 41h).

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
LOOP:   JNB   RI,LOOP        ; wait for a byte
        MOV   A,SBUF
        CLR   RI
        CJNE  A,#'a',N1      ; compare with 'a' (carry = A is below 'a')
N1:     JC    SEND           ; below 'a': not a lowercase letter
        CJNE  A,#'z'+1,N2    ; compare with the character after 'z'
N2:     JNC   SEND           ; above 'z': not a lowercase letter
        ANL   A,#0DFh        ; clear bit 5: 'a'..'z' becomes 'A'..'Z'
SEND:   MOV   SBUF,A
WAIT:   JNB   TI,WAIT
        CLR   TI
        SJMP  LOOP
        END
