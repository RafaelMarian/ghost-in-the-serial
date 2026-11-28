# Demo video script (about 3 minutes)

Record the deployed site at 1920×1080 in a dark room tone. Turn on "sound" in the breadboard panel before the buzzer scene. Keep the mouse slow.

## Captions while you record

Open **https://ghostintheserial.netlify.app/?demo** (full screen with F11). A caption bar appears at the bottom of the page, and your screen recording captures it, so no editing is needed.

| Key | Effect |
|---|---|
| **PageDown** | next caption (the page starts blank; the first press shows caption 1) |
| **PageUp** | previous caption |
| **Ctrl+Alt+→ / ←** | next / previous, also while the cursor is in the code editor or the console |
| **Ctrl+Alt+H** | hide / show the caption bar |

`?demo=6` starts at caption 6, handy for re-recording one scene. A wireless presenter clicker works too, because it sends PageDown and PageUp.

The four **Kiro** captions are not in the overlay, because that part is recorded in Kiro, not in the browser. In Clipchamp, add them over the Kiro clip with **Text** (one text box each, about 8 seconds):
1. Built with Kiro: specs pinned down all 255 opcodes and their timing.
2. Hooks run the tests on every save and guard the verified HEX images.
3. Property-based tests found a real bug the unit tests missed.
4. Through our MCP server, Kiro runs the very chip it is programming.

**Subtitles for YouTube:** upload `docs/demo-captions.srt` (YouTube Studio → Subtitles → Upload file, "with timing"). It holds all 19 lines at the times below; adjust the times in YouTube's editor if your takes are longer or shorter. The captions live in `src/ui/demoCaptions.ts`; after editing them run `npm run captions` to regenerate the `.srt`.

Record the scenes in this order. Press PageDown when you reach the moment in the "Voice-over" column.

| Time | On screen | Voice-over |
|---|---|---|
| 0:00-0:15 | Title card, then the page loads with the CRT flicker | "In 1980 Intel released the 8051. It taught a generation of engineers, and it still hides in remote controls and washing machines. But you can't see it think. Until now." |
| 0:15-0:40 | Pick **BOO! over UART**, press **Step** a few times. Point at the narrator line and a red flash | "This is Ghost in the Serial: a real 8051 emulator in the browser. Every instruction is explained in plain English, and anything that changes flashes like an afterimage." |
| 0:40-0:55 | Press **Run**. "BOO!" types into the console. Click **⤢ Enlarge** on the chip: blocks glow, the TXD pin lights | "Run it, and the ghost speaks over the serial port. The x-ray shows which parts of the chip are working and which pins are moving." |
| 0:55-1:20 | Pick **Haunted LCD**, run: the LCD shows HAPPY KIROWEEN and the ghost. Pick **The pumpkin game**, press button A a few times, the digit counts. Pick **Spooky tune** with sound on | "The haunted breadboard wires it to real parts: an LCD with a custom ghost character, a seven-segment digit, buttons and a buzzer you can hear." |
| 1:20-1:50 | Open **Lessons**, choose "Light the lantern". Press Check on the starter (red curse), change one number, Check again (green), candle lights | "For beginners there are lessons. Change a line, press Check, and the emulator runs your code and tells you exactly what went wrong." |
| 1:50-2:10 | Press **Ask the Ghost**. The bubble explains the last step | "Stuck? Ask the Ghost. It explains what just happened using only the real emulator state, with Amazon Bedrock, or offline when there's no network." |
| 2:10-2:45 | Switch to Kiro: the `.kiro/specs` folder, a hook firing on save, then Kiro chat calling `run_8051` through MCP on a new routine | "It was built with Kiro. Specs pinned down all 255 opcodes and their timing. Hooks run the tests and protect the verified images. Property-based tests found a real bug. And through our MCP server, Kiro can run the chip it's programming." |
| 2:45-3:00 | Back to the app, slow zoom on the chip | "Ghost in the Serial. A dead chip, back from the grave. Open it, press Step." Show the URL. |

Keep the video under 3 minutes; check the current Devpost limit before recording.
