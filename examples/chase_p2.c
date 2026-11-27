/* chase_p2.c - a light runs back and forth along P2.
   C equivalent of chase_p2.asm (SDCC style). For reading: the emulator runs the assembly. */
#include <8051.h>

static void delay(void)
{
    unsigned char i, j;
    for (i = 255; i != 0; i--)
        for (j = 255; j != 0; j--) ;
}

void main(void)
{
    unsigned char a = 0x01;          /* one lit pin: P2.0 */

    while (1) {
        /* travel left: 01h, 02h, 04h ... 80h */
        for (;;) {
            P2 = a;  delay();
            if (a == 0x80) { a >>= 1; break; }   /* bounce */
            a <<= 1;
        }
        /* travel right: 40h, 20h ... 01h */
        for (;;) {
            P2 = a;  delay();
            if (a == 0x01) { a <<= 1; break; }   /* bounce */
            a >>= 1;
        }
    }
}
