; chase_p2.asm - a light runs back and forth along P2 ("the wandering spirit")
; RL / RR shift a single 1 bit left and right; each position is shown on P2.

        ORG   0000h
START:  MOV   A,#01h         ; one lit pin: P2.0
LEFT:   MOV   P2,A           ; show it
        ACALL DELAY
        CJNE  A,#80h,GOL     ; reached P2.7 yet?
        RR    A              ; yes: bounce back (80h -> 40h)
        SJMP  RIGHT
GOL:    RL    A              ; no: move one pin to the left
        SJMP  LEFT
RIGHT:  MOV   P2,A
        ACALL DELAY
        CJNE  A,#01h,GOR     ; reached P2.0 yet?
        RL    A              ; yes: bounce (01h -> 02h)
        SJMP  LEFT
GOR:    RR    A              ; no: move one pin to the right
        SJMP  RIGHT

DELAY:  MOV   R7,#0FFh       ; about 130,000 machine cycles
D1:     MOV   R6,#0FFh
D2:     DJNZ  R6,D2
        DJNZ  R7,D1
        RET
        END
