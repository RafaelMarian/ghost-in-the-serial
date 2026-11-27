/* buzzer_tune.c - a short spooky tune on the buzzer (P3.5) with candles on P1.
   C equivalent of buzzer_tune.asm (SDCC style). For reading: the emulator runs the assembly.
   Wiring: P3.5 = piezo buzzer, P1 = candles. */
#include <8051.h>

#define BUZZ P3_5

struct note { unsigned char wait, blocks, candles; };

static const struct note tune[] = {
    { 150,  8, 0x03 },
    { 120,  8, 0x0C },
    { 100,  8, 0x30 },
    { 130,  8, 0xC0 },
    { 200, 16, 0xFF },
    {   0,  0, 0x00 }    /* end */
};

static void pause(void)
{
    unsigned char i, j;
    for (i = 60; i != 0; i--)
        for (j = 250; j != 0; j--) ;
}

void main(void)
{
    const struct note *n;
    unsigned char blocks, flips, w;

    while (1) {
        for (n = tune; n->wait != 0; n++) {
            P1 = n->candles;
            for (blocks = n->blocks; blocks != 0; blocks--)
                for (flips = 64; flips != 0; flips--) {
                    BUZZ = !BUZZ;                      /* flip the pin */
                    for (w = n->wait; w != 0; w--) ;   /* wait = pitch */
                }
            BUZZ = 1;
            P1 = 0;
            pause();
        }
        pause(); pause();
    }
}
