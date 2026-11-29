// node seating_report.mjs seating.json result.json brute.json brief.md out.html
import fs from "node:fs";
const [sp, r, b, br, out] = process.argv.slice(2);
const fact = (n) => { let x = 1n; for (let i = 2n; i <= BigInt(n); i++) x *= i; return x; };
const parts = (n, t) => Number(fact(n) / (fact(n / t) ** BigInt(t) * fact(t)));
const data = { spec: JSON.parse(fs.readFileSync(sp, "utf8")), result: JSON.parse(fs.readFileSync(r, "utf8")), brute: JSON.parse(fs.readFileSync(b, "utf8")), brief: fs.readFileSync(br, "utf8") };
data.scale28 = parts(28, 4) / parts(24, 4); data.scale32 = parts(32, 4) / parts(24, 4);
fs.writeFileSync(out, fs.readFileSync(new URL("./seating_report.template.html", import.meta.url), "utf8").replace("/*DATA*/null", () => JSON.stringify(data).replace(/<\//g, "<\\/")));
console.log("wrote", out);
