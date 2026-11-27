# Submission checklist (deadline: Dec 4, 2026, 2:00 PM PT)

Rules: https://kiroween.devpost.com/rules (re-read before submitting).

## Must do (you)
- [ ] Create `.kiro/settings/mcp.json` (content in README.md, "The MCP server"), open Kiro's MCP panel and confirm `ghost-8051` is connected. If it fails, use an absolute path to `mcp-dist/server.js`.
- [ ] Put your name in `LICENSE`.
- [ ] Open the app in a browser and click through every feature (examples, Run/Step, chip enlarge, breadboard buttons and sound, lessons Check, Write code, Ask the Ghost, serial console). Report anything odd.
- [ ] Create a **public** GitHub repo. Make sure `.kiro/` is committed (it is not in `.gitignore`), and `mcp-dist/` too:
  ```powershell
  git init
  git add .
  git commit -m "Ghost in the Serial"
  git branch -M main
  git remote add origin https://github.com/<you>/ghost-in-the-serial.git
  git push -u origin main
  ```
- [ ] Deploy on Netlify (connect the repo). Optional: add the Bedrock variables from docs/AI_SETUP.md for the AI Ghost, then test "Ask the Ghost" on the live site.
- [ ] Record the demo video (docs/DEMO_SCRIPT.md), upload it publicly (YouTube/Vimeo).
- [ ] Write the Kiro usage section from docs/KIRO_USAGE.md in your own words.
- [ ] Devpost form: category **Resurrection**, live URL, repo URL, video URL, description, testing instructions ("no login; pick an example and press Run").

## Optional bonus prizes
- [ ] Blog post about building it with Kiro, mentioning Kiroween Hackathon 2026 (Blog Post prize).
- [ ] Social post starting with `#KiroweenHackathon26` (Social Blitz prize).
- [ ] If you took part in Kiroween 2025, say so (Ghost of Kiroween Past prize).
