/* pumpkin.c - the pumpkin game: candles flicker, button A counts, button B resets.
   C equivalent of pumpkin.asm (SDCC style). For reading: the emulator runs the assembly.
   Wiring: P1 = candles, P2 = 7-segment, P3.2 = button A, P3.3 = button B (pressed = 0). */
#include <8051.h>

#define BTN_A P3_2
#define BTN_B P3_3

static const unsigned char digits[10] = {
    0x3F, 0x06, 0x5B, 0x4F, 0x66, 0x6D, 0x7D, 0x07, 0x7F, 0x6F
};

static void delay(void)
{
    unsigned char i, j;
    for (i = 60; i != 0; i--)
        for (j = 250; j != 0; j--) ;
}

void main(void)
{
    unsigned char candles = 1, count = 0;
    __bit held = 0;

    P2 = digits[count];
    while (1) {
        /* flicker: shift left, mix in bits when a 1 falls out */
        unsigned char carry = candles & 0x80;
        candles <<= 1;
        if (carry) candles ^= 0x1D;
        P1 = candles;

        if (!BTN_B) { count = 0; P2 = digits[count]; }

        if (!BTN_A) {
            if (!held) {
                held = 1;
                if (++count == 10) count = 0;
                P2 = digits[count];
            }
        } else {
            held = 0;
        }
        delay();
    }
}
