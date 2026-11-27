; timer_irq.asm - a heartbeat from a timer interrupt ("the ghost's pulse")
; Timer 0 overflows every 46,080 machine cycles (50 ms at 11.0592 MHz). Each overflow
; interrupts the CPU, which jumps to the handler at 000Bh, flips P1.0 and returns.
; The main program does nothing at all: the interrupt does all the work.

        ORG   0000h
        LJMP  MAIN           ; reset vector: jump over the interrupt vectors

        ORG   000Bh          ; Timer 0 overflow vector
        LJMP  T0ISR

        ORG   0030h
MAIN:   MOV   TMOD,#01h      ; Timer 0, mode 1 (16-bit)
        MOV   TH0,#4Ch       ; 4C00h = 65536 - 46080
        MOV   TL0,#00h
        SETB  ET0            ; enable the Timer 0 interrupt
        SETB  EA             ; enable interrupts globally
        SETB  TR0            ; start the timer
IDLE:   SJMP  IDLE           ; wait forever; the interrupt does the work

T0ISR:  MOV   TH0,#4Ch       ; reload for the next 50 ms
        MOV   TL0,#00h
        CPL   P1.0           ; heartbeat
        RETI
        END
