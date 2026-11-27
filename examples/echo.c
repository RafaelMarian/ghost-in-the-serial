/* echo.c - the ghost repeats whatever you type.
   C equivalent of echo.asm (SDCC style). For reading: the emulator runs the assembly. */
#include <8051.h>

void main(void)
{
    TMOD = 0x20;      /* Timer 1, mode 2 (auto-reload)   */
    TH1  = 0xFD;      /* 9600 baud at 11.0592 MHz        */
    TL1  = 0xFD;
    SCON = 0x50;      /* serial mode 1, receiver enabled */
    TR1  = 1;         /* start the baud clock            */

    while (1) {
        while (!RI) ;         /* wait for a byte         */
        unsigned char c = SBUF;
        RI = 0;
        SBUF = c;             /* send it back            */
        while (!TI) ;
        TI = 0;
    }
}
