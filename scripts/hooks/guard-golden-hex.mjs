// PreToolUse hook: the three examples/*.hex files were verified against SDCC and ucsim
// (see examples/README.md). Ask the user before any tool writes to them.
// Reads the hook event JSON on stdin; prints a permission decision on stdout.

let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  input += chunk;
});
process.stdin.on('end', () => {
  // The event shape is not needed in detail: look for a path to a golden HEX file anywhere in it.
  const normalized = input.replace(/\\\\/g, '/').replace(/\\/g, '/');
  const golden = /examples\/(blink_p1|counter_p2|uart_boo)\.hex/i.exec(normalized);
  if (golden) {
    process.stdout.write(
      JSON.stringify({
        hookSpecificOutput: {
          permissionDecision: 'ask',
          permissionDecisionReason:
            `${golden[0]} is a verified golden image (cross-checked with SDCC sdas8051 and ucsim). ` +
            'The assembler tests compare against it byte for byte. Change it only on purpose.',
        },
      }),
    );
  }
  process.exit(0);
});
