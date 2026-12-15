import { collectIpos } from "../supabase/functions/_shared/ipo-collector.js";
import fs from "node:fs";
import path from "node:path";
const file = process.argv[2];
if (!file)
  throw Error(
    "Provide an absolute PRIVATE output path outside this repository",
  );
const repo = path.resolve(new URL("..", import.meta.url).pathname),
  target = path.resolve(file);
if (
  !path.isAbsolute(file) ||
  target === repo ||
  target.startsWith(repo + path.sep)
)
  throw Error("Never write IPO data to the public repository");
const previous = fs.existsSync(target)
  ? JSON.parse(fs.readFileSync(target, "utf8"))
  : null;
const result = await collectIpos({ previous });
fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
fs.writeFileSync(target, JSON.stringify(result), { mode: 0o600 });
console.log(
  JSON.stringify({
    count: result.stocks.length,
    failed: result.errors.length,
    detailFailed: result.detailErrors.length,
    candidates: result.candidates,
    excluded: result.excludedCount,
    from: result.from,
    to: result.to,
    through: result.completedThrough,
  }),
);
if (result.errors.length || result.detailErrors.length) process.exitCode = 1;
