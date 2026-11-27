/* hello_name.c - "Who goes there?" The ghost asks your name and greets you.
   C equivalent of hello_name.asm (SDCC style). For reading: the emulator runs the assembly. */
#include <8051.h>

static void putc_(unsigned char c)
{
    SBUF = c;
    while (!TI) ;
    TI = 0;
}

static unsigned char getc_(void)
{
    while (!RI) ;
    RI = 0;
    return SBUF;
}

static void puts_(const char *s)
{
    while (*s) putc_(*s++);
}

void main(void)
{
    unsigned char name[16];
    unsigned char n, i, c;

    TMOD = 0x20;  TH1 = 0xFD;  TL1 = 0xFD;
    SCON = 0x50;
    TR1  = 1;

    while (1) {
        puts_("Who goes there? ");
        n = 0;
        while (n < 16 && (c = getc_()) != '\r')   /* Enter ends the name */
            name[n++] = c;

        puts_("Hello, ");
        for (i = 0; i < n; i++) putc_(name[i]);
        puts_("! BOO!\r\n");
    }
}
