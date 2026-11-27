/* counter_p2.c - a binary counter on P2.
   C equivalent of counter_p2.asm (SDCC style). For reading: the emulator runs the assembly. */
#include <8051.h>

static void delay(void)
{
    unsigned char i, j;
    for (i = 255; i != 0; i--)
        for (j = 255; j != 0; j--) ;
}

void main(void)
{
    unsigned char n = 0;             /* R0 */

    while (1) {
        P2 = n;                      /* MOV P2,R0 */
        n++;                         /* INC R0: wraps from 255 back to 0 */
        delay();
    }
}
