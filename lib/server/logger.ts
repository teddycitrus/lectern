export interface Logger {
  debug: (...a: unknown[]) => void;
  info: (...a: unknown[]) => void;
  warn: (...a: unknown[]) => void;
  error: (...a: unknown[]) => void;
}
export const noopLogger: Logger = { debug() {}, info() {}, warn() {}, error() {} };
export function makeLogger(tag: string): Logger {
  const p = `[${tag}]`;
  return {
    debug: () => {},
    info: (...a) => console.log(p, ...a),
    warn: (...a) => console.warn(p, ...a),
    error: (...a) => console.error(p, ...a),
  };
}
