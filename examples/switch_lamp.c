/* switch_lamp.c - a push button lights a lamp.
   C equivalent of switch_lamp.asm (SDCC style). For reading: the emulator runs the assembly. */
#include <8051.h>

void main(void)
{
    while (1) {
        P1_0 = !P3_2;      /* button pulls the pin low when pressed */
    }
}
