import handler from "vinext/server/fetch-handler";
import { runWithExecutionContext } from "../src/lib/runtime/execution-context";

type WorkerGlobal = typeof globalThis & {
  __cloudflareEnv?: Record<string, unknown>;
};

const worker = {
  async fetch(request: Request, env: Record<string, unknown>, ctx: unknown): Promise<Response> {
    (globalThis as WorkerGlobal).__cloudflareEnv = env;
    return runWithExecutionContext(ctx, () => handler.fetch(request, env as never, ctx as never));
  },
};

export default worker;
