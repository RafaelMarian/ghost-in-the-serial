/* shout.c - everything you type comes back in CAPITAL LETTERS.
   C equivalent of shout.asm (SDCC style). For reading: the emulator runs the assembly. */
#include <8051.h>

void main(void)
{
    TMOD = 0x20;  TH1 = 0xFD;  TL1 = 0xFD;
    SCON = 0x50;
    TR1  = 1;

    while (1) {
        while (!RI) ;
        unsigned char c = SBUF;
        RI = 0;

        if (c >= 'a' && c <= 'z')
            c &= 0xDF;        /* clear bit 5: 'a' (61h) becomes 'A' (41h) */

        SBUF = c;
        while (!TI) ;
        TI = 0;
    }
}
