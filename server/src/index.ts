import app from "./app.js";
import { config } from "./config.js";
import { copyMenuToSandboxIfNeeded } from "./sandboxCopy.js";
import { resetLocationCache, appCafes } from "./app.js";
import { startNotifier } from "./notify.js";

app.listen(config.port, () => {
  console.log(`Kidd order server on :${config.port} (${config.squareEnv})`);
  copyMenuToSandboxIfNeeded().finally(() => { resetLocationCache(); startNotifier(appCafes); });
});
