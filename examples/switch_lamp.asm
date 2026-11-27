; switch_lamp.asm - a push button lights a lamp ("the doorbell")
; Try it: click the P3.2 LED in the Ports panel to "press the button" (it pulls the pin LOW).
; The lamp on P1.0 lights while the button is pressed.
; This is how real hardware reads inputs: the CPU polls a pin and reacts.

        ORG   0000h
LOOP:   MOV   C,P3.2         ; read the button pin into the carry flag
        CPL   C              ; pressed = pin low, so flip it: pressed -> 1
        MOV   P1.0,C         ; copy to the lamp
        SJMP  LOOP
        END
