import app from "./app.js";
import { config } from "./config.js";
import { copyMenuToSandboxIfNeeded } from "./sandboxCopy.js";
import { resetLocationCache } from "./app.js";

app.listen(config.port, () => {
  console.log(`Kidd order server on :${config.port} (${config.squareEnv})`);
  copyMenuToSandboxIfNeeded().finally(resetLocationCache);
});
