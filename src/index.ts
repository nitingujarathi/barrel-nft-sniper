import { approveCommand } from "./approve.js";
import { check, execute } from "./mint.js";

try {
  const a = process.argv.slice(2);

  if (a[0] === "--approve") {
    await approveCommand(a[1] || "");
  } else if (a[0] === "--check") {
    await check();
  } else if (a[0] === "--dry") {
    await execute({ dryRun: true });
  } else {
    await execute({ dryRun: false });
  }
} catch (e) {
  console.error(
    "\nERROR:",
    e instanceof Error ? e.message : e
  );
  process.exitCode = 1;
}
