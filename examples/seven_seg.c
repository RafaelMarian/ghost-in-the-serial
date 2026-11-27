/* seven_seg.c - countdown 9..0 on the 7-segment display, then a dash, forever.
   C equivalent of seven_seg.asm (SDCC style). For reading: the emulator runs the assembly.
   Wiring: P2 = segments a..g, dp (bit0..bit7), 1 = lit. */
#include <8051.h>

static const unsigned char digits[10] = {
    0x3F, 0x06, 0x5B, 0x4F, 0x66, 0x6D, 0x7D, 0x07, 0x7F, 0x6F
};

static void delay(void)
{
    unsigned char i, j;
    for (i = 255; i != 0; i--)
        for (j = 255; j != 0; j--) ;
}

void main(void)
{
    signed char n;

    while (1) {
        for (n = 9; n >= 0; n--) {
            P2 = digits[n];
            delay();
        }
        P2 = 0x40;       /* only segment g: a dash */
        delay();
    }
}
