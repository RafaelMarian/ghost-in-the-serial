/* lcd_hello.c - "HAPPY KIROWEEN" on a 16x2 LCD with a custom ghost character.
   C equivalent of lcd_hello.asm (SDCC style). For reading: the emulator runs the assembly.
   Wiring: P0 = LCD data bus, P3.6 = RS, P3.7 = E (data is taken when E falls). */
#include <8051.h>

#define LCD_RS P3_6
#define LCD_E  P3_7

static const unsigned char ghost[8] = { 0x0E, 0x1F, 0x15, 0x1F, 0x1F, 0x1F, 0x15, 0x00 };

static void lcd_out(unsigned char b)
{
    P0 = b;          /* byte on the data bus */
    LCD_E = 1;       /* raise E ... */
    LCD_E = 0;       /* ... and drop it: the LCD latches the byte */
}

static void lcd_cmd(unsigned char c)  { LCD_RS = 0; lcd_out(c); }
static void lcd_data(unsigned char d) { LCD_RS = 1; lcd_out(d); }

static void lcd_puts(const char *s)
{
    while (*s) lcd_data(*s++);
}

void main(void)
{
    unsigned char i;

    LCD_E = 0;
    lcd_cmd(0x38);   /* 8-bit bus, 2 lines */
    lcd_cmd(0x0C);   /* display on, cursor off */
    lcd_cmd(0x06);   /* cursor moves right */
    lcd_cmd(0x01);   /* clear */

    lcd_cmd(0x40);   /* CGRAM address 0: draw custom character 0 */
    for (i = 0; i < 8; i++) lcd_data(ghost[i]);

    lcd_cmd(0x80);   /* line 1, column 0 */
    lcd_puts("HAPPY KIROWEEN");

    lcd_cmd(0xC4);   /* line 2, column 4 */
    lcd_data(0);     /* ghost */
    lcd_puts(" BOO! ");
    lcd_data(0);     /* ghost */

    while (1) ;
}
