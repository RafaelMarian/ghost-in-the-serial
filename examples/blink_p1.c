/* blink_p1.c - toggle P1.0 forever.
   C equivalent of blink_p1.asm (SDCC style). For reading: the emulator runs the assembly. */
#include <8051.h>

static void delay(void)
{
    unsigned char i, j;
    for (i = 255; i != 0; i--)       /* DJNZ R7 */
        for (j = 255; j != 0; j--) ; /* DJNZ R6 */
}

void main(void)
{
    while (1) {
        P1_0 = !P1_0;                /* CPL P1.0 */
        delay();                     /* ACALL DELAY */
    }
}
