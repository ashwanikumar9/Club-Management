import { readFileSync } from "node:fs";
const rows = readFileSync(`artifacts/sim/round-${process.argv[2] ?? 1}/results.jsonl`, "utf8").trim().split("\n").map((l) => JSON.parse(l));
const bad = rows.filter((r) => !r.ok);
console.log(`${rows.length} checks, ${bad.length} failed`);
for (const r of bad) console.log(`- [${r.kind}] ${r.sport} / ${r.scenario}: ${r.title}\n    want ${r.expected}\n    got  ${r.actual}\n    ${r.shot ?? ""}`);
