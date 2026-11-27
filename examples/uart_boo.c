/* uart_boo.c - print "BOO!\r\n" once on the serial port, then stop.
   C equivalent of uart_boo.asm (SDCC style). For reading: the emulator runs the assembly. */
#include <8051.h>

static const char msg[] = "BOO!\r\n";

void main(void)
{
    const char *p = msg;

    TMOD = 0x20;      /* Timer 1, mode 2 (8-bit auto-reload) */
    TH1  = 0xFD;      /* reload value: 9600 baud at 11.0592 MHz */
    TL1  = 0xFD;
    SCON = 0x50;      /* serial mode 1, receiver enabled */
    TR1  = 1;         /* start Timer 1 */

    while (*p) {
        SBUF = *p++;  /* send one byte */
        while (!TI) ; /* wait until it has been sent */
        TI = 0;
    }

    while (1) ;       /* SJMP $ : the spirit rests */
}
