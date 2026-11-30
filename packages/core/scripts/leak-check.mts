// Manual check: starting and disposing an OpenCode backend, then exiting at once, must leave no server behind.
import { createOpenCodeBackend, ApprovalBroker } from "../src/index";

const b = createOpenCodeBackend({ model: { providerID: "opencode", modelID: process.env.OC_MODEL ?? "big-pickle" } });
const it = b.run({ prompt: "Reply with the single word: ok", workspace: process.cwd(), mode: "ask" }, new ApprovalBroker())[Symbol.asyncIterator]();
await it.next(); // the server is up once the first event arrives
await b.dispose?.();
process.exit(0); // exit straight after dispose, the case that used to leak
