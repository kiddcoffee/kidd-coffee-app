import app from "./app.js";
import { config } from "./config.js";

app.listen(config.port, () => console.log(`Kidd order server on :${config.port} (${config.squareEnv})`));
