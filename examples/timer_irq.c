/* timer_irq.c - a heartbeat from a timer interrupt.
   C equivalent of timer_irq.asm (SDCC style). For reading: the emulator runs the assembly. */
#include <8051.h>

/* Timer 0 overflow interrupt (vector 000Bh): runs every 50 ms. */
void timer0_isr(void) __interrupt(1)
{
    TH0 = 0x4C;          /* reload: 65536 - 46080 */
    TL0 = 0x00;
    P1_0 = !P1_0;        /* heartbeat */
}

void main(void)
{
    TMOD = 0x01;         /* Timer 0, mode 1 (16-bit) */
    TH0  = 0x4C;
    TL0  = 0x00;
    ET0  = 1;            /* enable the Timer 0 interrupt */
    EA   = 1;            /* enable interrupts globally   */
    TR0  = 1;            /* start the timer              */

    while (1) ;          /* the interrupt does all the work */
}
