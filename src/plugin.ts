import { GigaCodeAuthManager } from "./gigacode/auth.js";
import { logger } from "./gigacode/logger.js";
import {
  configureAuthManager,
  loadProviderConfig,
  type PluginContext,
} from "./plugin/config.js";
import { startLocalProxy } from "./plugin/proxy.js";
import { setMaxConcurrentRequests } from "./plugin/transport.js";
import { setModelOutputLimits } from "./plugin/translation.js";

export { isGigaProvider } from "./plugin/index.js";

const authManager = new GigaCodeAuthManager();

export const GigaCodeConnectorPlugin = {
  id: "gigachat",
  async setup(ctx: PluginContext) {
    const config = loadProviderConfig();
    setModelOutputLimits(config.outputLimits);
    setMaxConcurrentRequests(config.maxConcurrentRequests);
    if (!ctx.session) throw new Error("GigaChat requires OpenCode V2 HTTP request hooks");
    const proxy = await startLocalProxy(authManager);
    await configureAuthManager(proxy.authManager, ctx, config.options, config.providerID);
    await ctx.session.hook("http.request", ({ request }) => proxy.authorize(request));
    logger.log("GigaChat plugin initialized.");
  },
};

export default GigaCodeConnectorPlugin;
