// Build a self-contained HTML report from a solver run.
// Usage: node build_report.mjs problem.json result.json brute.json out.html
import fs from "node:fs";
const [p, r, b, out] = process.argv.slice(2);
const data = { problem: JSON.parse(fs.readFileSync(p, "utf8")), result: JSON.parse(fs.readFileSync(r, "utf8")), brute: JSON.parse(fs.readFileSync(b, "utf8")) };
const html = fs.readFileSync(new URL("./report.template.html", import.meta.url), "utf8").replace("/*DATA*/null", JSON.stringify(data));
fs.writeFileSync(out, html); console.log("wrote", out, html.length, "bytes");
