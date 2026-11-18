import { readFileSync } from "node:fs";

/**
 * Minimal dotenv: KEY=value lines, optional `export ` prefix, # comments, single/double quotes
 * (double quotes understand \n). Never logs values.
 * @param {string} text
 * @returns {Record<string, string>}
 */
export function parseEnv(text) {
  const out = {};
  for (const rawLine of String(text ?? "").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_.-]*)\s*=\s*(.*)$/.exec(line);
    if (!match) continue;
    const [, key, rest] = match;
    let value = rest.trim();
    const quote = value[0];
    if ((quote === '"' || quote === "'") && value.indexOf(quote, 1) > 0) {
      value = value.slice(1, value.indexOf(quote, 1));
      if (quote === '"') value = value.replace(/\\n/g, "\n");
    } else {
      // Unquoted: strip a trailing " # comment".
      const hash = value.search(/\s#/);
      if (hash >= 0) value = value.slice(0, hash).trim();
    }
    out[key] = value;
  }
  return out;
}

/**
 * Load env files into process.env without overriding variables that are already set.
 * Earlier files win over later ones (pass [".env.local", ".env"]).
 * @returns {string[]} the files that were found and loaded
 */
export function loadEnvFiles(paths, env = process.env) {
  const loaded = [];
  for (const file of paths) {
    let text;
    try {
      text = readFileSync(file, "utf8");
    } catch {
      continue;
    }
    for (const [key, value] of Object.entries(parseEnv(text))) {
      if (env[key] === undefined || env[key] === "") env[key] = value;
    }
    loaded.push(file);
  }
  return loaded;
}
