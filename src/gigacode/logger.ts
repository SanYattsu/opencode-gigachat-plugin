type LogLevel = "debug" | "info" | "warn" | "error";

class PluginLogger {
  log(message: string, metadata?: unknown) {
    this.write("info", message, metadata);
  }

  warn(message: string, metadata?: unknown) {
    this.write("warn", message, metadata);
  }

  error(message: string, metadata?: unknown) {
    this.write("error", message, metadata);
  }

  private write(level: LogLevel, message: string, metadata?: unknown) {
    const isDebug =
      process.env.GIGACHAT_DEBUG === "true" ||
      process.env.OPENCODE_DEBUG === "true";
    if (!isDebug) return;

    const line = `[GigaChat] [${level.toUpperCase()}] ${message}`;
    if (metadata === undefined) {
      console.error(line);
    } else {
      console.error(line, metadata);
    }
  }
}

export const logger = new PluginLogger();
