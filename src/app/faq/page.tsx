// FAQ: how to structure input files, engine guidance, telemetry glossary.

import type { Metadata } from "next";
import Link from "next/link";
import { OPERATOR_DOC, SOLVER_FUNCTIONS } from "@/lib/functions";
import SiteFooter from "@/components/SiteFooter";
import { AUTHOR, SITE_URL } from "@/lib/site";

export const metadata: Metadata = {
  title: "FAQ — How to Use This Free Online Excel-Style Solver",
  description:
    "How to structure input .xlsx/.csv files for EPICAC, the free online solver; which engine to choose (Simplex LP, GRG Nonlinear, Evolutionary); supported Excel functions; and how to read run telemetry and sensitivity reports.",
  alternates: { canonical: "/faq" },
};

// FAQPage rich-result structured data (concise mirrors of the sections below).
const faqJsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: [
    {
      "@type": "Question",
      name: "What is EPICAC?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "EPICAC (Every Problem Is Constraints And Cells) is a free online solver — an Excel-Solver-style optimizer that runs entirely in your browser with three engines: Simplex LP/MIP (HiGHS), GRG Nonlinear, and Evolutionary. Nothing is uploaded; your data stays on your machine.",
      },
    },
    {
      "@type": "Question",
      name: "Is EPICAC really free?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "Yes — completely free, no signup, no upload, open source. It runs as a static site and all computation happens in your browser via WebAssembly.",
      },
    },
    {
      "@type": "Question",
      name: "How do I structure an input .xlsx or .csv file?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "The same way you'd set up Excel's Solver: one contiguous range of decision-variable cells (plain numbers), a single objective formula cell (usually SUMPRODUCT), and one row per constraint with a formula left side and a constant or cell right side. Download a template .xlsx from the Templates page to see the pattern.",
      },
    },
    {
      "@type": "Question",
      name: "Which solver engine should I use?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "Simplex LP for linear models (exact optimum with shadow prices and reduced costs, supports integer and binary variables). GRG Nonlinear for smooth curved models. Evolutionary for non-smooth models with IF/MIN/MAX or AllDifferent constraints.",
      },
    },
    {
      "@type": "Question",
      name: "Can it replace Excel's Solver?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "For most models, yes — it covers the same objective/variables/constraints workflow, the same three engine families, and imports Excel workbooks with formulas. It adds live convergence telemetry, run history, comparison, and solution-ensemble insights Excel doesn't have.",
      },
    },
    {
      "@type": "Question",
      name: "Are solver runs reproducible?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "Yes. The evolutionary and nonlinear engines use a seedable deterministic random number generator, and every run records its seed, full configuration, and a hash of the sheet — same inputs, same result, bit for bit.",
      },
    },
    {
      "@type": "Question",
      name: "How big can models get?",
      acceptedAnswer: {
        "@type": "Answer",
        text: "The hard cap is 1000 decision variables; a few hundred is comfortable. LP models solve in milliseconds, and the Rust/WebAssembly engines evaluate tens of thousands of full-sheet formula passes per second.",
      },
    },
    {
      "@type": "Question",
      name: "Who built EPICAC?",
      acceptedAnswer: {
        "@type": "Answer",
        text: `EPICAC was built by ${AUTHOR.name}, a developer in Connecticut (CT), as a free open-source project. The name honors Kurt Vonnegut's 1950 short story about a problem-solving computer.`,
      },
    },
  ],
};

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-8">
      <h2 className="text-base font-semibold text-ink mb-2">{title}</h2>
      <div className="text-sm text-ink-2 leading-relaxed flex flex-col gap-2">{children}</div>
    </section>
  );
}

function Code({ children }: { children: React.ReactNode }) {
  return (
    <code className="font-mono text-[12.5px] bg-surface-2 border border-hair rounded px-1 py-0.5">
      {children}
    </code>
  );
}

export default function FaqPage() {
  return (
    <div className="flex-1 min-h-0 overflow-y-auto">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
      />
      <div className="max-w-3xl mx-auto p-6">
        <h1 className="text-xl font-semibold mb-6">
          FAQ — using EPICAC, the free online solver
        </h1>

        <Section title="What is EPICAC?">
          <p>
            <strong className="text-ink">E</strong>very <strong className="text-ink">P</strong>roblem{" "}
            <strong className="text-ink">I</strong>s <strong className="text-ink">C</strong>onstraints{" "}
            <strong className="text-ink">A</strong>nd <strong className="text-ink">C</strong>ells — an
            Excel-Solver-style optimizer that runs entirely in your browser. Three engines —
            Simplex LP/MIP (<a className="underline" href="https://highs.dev">HiGHS</a>, compiled
            to WebAssembly), GRG Nonlinear, and Evolutionary (both written in Rust, compiled to
            WebAssembly) — plus live telemetry, run history, and ensemble insights that Excel
            never gave you. Nothing is uploaded anywhere; your data stays on your machine.
          </p>
        </Section>

        <Section title="How do I structure an input .xlsx / .csv?">
          <p>
            The same way you&apos;d set up a model for Excel&apos;s Solver. There are no magic
            headers — the solver reads cells, formulas, and the model you configure in the panel.
            The conventions that make life easy:
          </p>
          <ul className="list-disc pl-5 flex flex-col gap-1.5">
            <li>
              <strong className="text-ink">One contiguous range of decision variables.</strong>{" "}
              Plain numbers (starting guesses), not formulas — e.g. units to make in{" "}
              <Code>B4:D4</Code>. A column layout <Code>(item, decision, data…)</Code> like the
              Knapsack template is the most readable pattern.
            </li>
            <li>
              <strong className="text-ink">A single objective formula cell</strong> that depends
              on the variables, usually via <Code>SUMPRODUCT</Code> — e.g.{" "}
              <Code>=SUMPRODUCT(B4:D4,B5:D5)</Code> for profit.
            </li>
            <li>
              <strong className="text-ink">One row per constraint</strong>: a formula cell for
              the left side (&quot;used&quot;), and a constant or cell for the right side
              (&quot;capacity&quot;). Ranges pair elementwise: <Code>F7:F9 ≤ H7:H9</Code> is
              three constraints.
            </li>
            <li>
              <strong className="text-ink">Label everything.</strong> Labels are ignored by the
              engines but flow into constraint reports and telemetry, so &quot;Labor ≤ 450&quot;
              reads as itself, not as &quot;c3&quot;.
            </li>
            <li>
              Keep models within <strong className="text-ink">columns A–Z and rows 1–250</strong>{" "}
              (the grid size). Import reads the first sheet of the workbook.
            </li>
          </ul>
          <p>
            The fastest way to learn the shape:{" "}
            <Link href="/templates" className="text-[var(--series-1)] underline">
              download a template .xlsx
            </Link>{" "}
            and swap in your data. Formulas are imported (<Code>cellFormula</Code>), so a
            workbook that solves in Excel usually drops straight in. You can also paste cells
            directly from Excel/Google Sheets into the grid.
          </p>
        </Section>

        <Section title="Which formula functions are supported?">
          <p>
            The grid itself (powered by HyperFormula) understands most Excel functions. The{" "}
            <em>solver engines</em> compile your formula graph to fast WASM bytecode and support
            the subset that covers virtually all Solver models:
          </p>
          <p className="text-xs text-muted">Operators: {OPERATOR_DOC}.</p>
          <div className="bg-surface border border-hair rounded-md p-3 overflow-x-auto">
            <table className="w-full text-xs">
              <tbody>
                {SOLVER_FUNCTIONS.map((f) => (
                  <tr key={f.name} className="border-t border-hair first:border-0">
                    <td className="py-1 pr-3 font-mono text-[var(--series-1)] whitespace-nowrap align-top">
                      {f.sig}
                    </td>
                    <td className="py-1 text-ink-2">{f.desc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>
            This list also lives behind the <Code>ƒx functions</Code> button next to the formula
            bar. If a formula in the objective/constraint dependency chain uses something else,
            the solve fails with a clear message naming the function — restructure with the
            supported set (SUMPRODUCT + IF covers a remarkable amount of ground). Yes, both{" "}
            <Code>SUM</Code> and <Code>SUMPRODUCT</Code> are fully supported — SUMPRODUCT is the
            workhorse for linear models.
          </p>
        </Section>

        <Section title="Which engine should I use?">
          <ul className="list-disc pl-5 flex flex-col gap-1.5">
            <li>
              <strong className="text-ink">Simplex LP</strong> — everything is linear
              (SUMPRODUCT-style formulas). Exact, proven optimum in milliseconds, handles{" "}
              <Code>int</Code>/<Code>bin</Code> via branch &amp; bound, and produces shadow
              prices and reduced costs. The solver checks linearity automatically and tells you
              if the model isn&apos;t.
            </li>
            <li>
              <strong className="text-ink">GRG Nonlinear</strong> — smooth curved formulas
              (squares, ratios, exponentials). Finds a local optimum from your starting values;
              raise <em>multistart</em> to sample several starts. Integer constraints are only
              approximated (rounded at the end).
            </li>
            <li>
              <strong className="text-ink">Evolutionary</strong> — anything goes: IF/MIN/MAX
              cliffs, AllDifferent, wild non-convexity. No optimality proof, but excellent
              answers with a bonus: a whole population of good solutions powering the Insights
              tab. Give every variable bounds for best results.
            </li>
          </ul>
        </Section>

        <Section title="Constraint types">
          <p>
            <Code>&lt;=</Code> <Code>&gt;=</Code> <Code>=</Code> compare a formula/cell (or
            range) to a number, cell, or range. <Code>int</Code> forces variable cells to
            integers, <Code>bin</Code> to 0/1, and <Code>alldiff</Code> makes a group of
            variables take distinct integer values (Evolutionary engine only). Variable-vs-constant
            constraints are also folded into bounds automatically.
          </p>
        </Section>

        <Section title="What does the telemetry mean?">
          <ul className="list-disc pl-5 flex flex-col gap-1.5">
            <li>
              <strong className="text-ink">Evolutionary</strong>: per-generation best / mean /
              worst objective, <em>diversity</em> (average spread of the population per variable
              — when it collapses, the search has committed), <em>feasible share</em>, and
              stagnation count. The final population (top N) is kept for the Insights tab.
            </li>
            <li>
              <strong className="text-ink">GRG</strong>: per-iteration objective, constraint
              violation, gradient norm (convergence = it approaching zero), step size, penalty
              weight μ, and restart index.
            </li>
            <li>
              <strong className="text-ink">LP/MIP</strong>: the raw HiGHS log (presolve,
              simplex/branch-and-bound progress), then a full sensitivity report — shadow prices
              (what one more unit of a binding resource is worth) and reduced costs.
            </li>
            <li>
              Every run exports as <strong className="text-ink">JSON</strong> (full trace +
              model + config snapshot) or <strong className="text-ink">CSV</strong> (per-iteration
              table) from the Results tab or the Runs page.
            </li>
          </ul>
        </Section>

        <Section title="Are runs reproducible?">
          <p>
            Yes — GA and GRG use a seedable deterministic RNG, and the run record stores the
            seed, full config, and a hash of the sheet. Same data + same config + same seed =
            identical trajectory, bit for bit. Change the seed to test how robust your answer is
            (the Runs page overlays convergence curves for exactly this).
          </p>
        </Section>

        <Section title="How big can models get?">
          <p>
            The hard cap is 1000 variables; a few hundred is comfortable. LP models solve in
            milliseconds at that scale. Evolutionary cost scales with population × generations ×
            formula complexity — the Rust bytecode evaluator typically does tens of thousands of
            full-sheet evaluations per second, so 200-variable models run in seconds.
          </p>
        </Section>

        <Section title="Why does my answer differ from Excel's?">
          <p>
            For LP: it shouldn&apos;t, beyond tie-breaking between equally-optimal solutions.
            For GRG/Evolutionary: both tools are heuristic and depend on starting points, seeds,
            and option settings — compare objective values, not variable-by-variable equality.
            If this tool finds a <em>better</em> objective than Excel did, that&apos;s not a bug;
            it happens more often than you&apos;d think.
          </p>
        </Section>

        <Section title="Why is it called EPICAC?">
          <p>
            Officially: <em>Every Problem Is Constraints And Cells</em>&nbsp;— which is also
            this tool&apos;s honest worldview. Write down what you can change, what limits you, and
            what &quot;better&quot; means, and almost any decision becomes a spreadsheet you can
            solve.
          </p>
          <p>
            Unofficially: the name tips its hat to{" "}
            <strong className="text-ink">&quot;EPICAC&quot;</strong>, Kurt Vonnegut&apos;s first
            published short story (Collier&apos;s, 1950 — you&apos;ll find it in{" "}
            <em>Welcome to the Monkey House</em>), about a room-sized vacuum-tube computer that
            people bring their hardest math problems. In the story, EPICAC is handed the one
            problem it can&apos;t optimize its way out of — being in love — and handles it with
            more grace than most of us would. It is the best thing ever written about asking a
            machine for answers to human questions, it takes fifteen minutes to read, and you
            should go read it.
          </p>
          <p className="text-muted">
            This EPICAC is not affiliated with the Vonnegut estate, only does optimization, and
            has no feelings about your constraints. So it goes.
          </p>
        </Section>

        <Section title="What open-source software powers this?">
          <p>This tool stands on excellent open source, and credit belongs where it&apos;s due:</p>
          <ul className="list-disc pl-5 flex flex-col gap-1.5">
            <li>
              <a className="underline text-ink" href="https://highs.dev">HiGHS</a> (MIT) — the
              high-performance LP/MIP solver from the University of Edinburgh, compiled to
              WebAssembly via{" "}
              <a className="underline" href="https://github.com/lovasoa/highs-js">highs-js</a>.
              It does all Simplex/branch-and-bound work and supplies the duals behind the
              sensitivity report.
            </li>
            <li>
              <a className="underline text-ink" href="https://hyperformula.handsontable.com">
                HyperFormula
              </a>{" "}
              (GPLv3, Handsontable) — the headless spreadsheet engine that evaluates the grid
              you see and edit.
            </li>
            <li>
              <a className="underline text-ink" href="https://sheetjs.com">SheetJS</a>{" "}
              (Apache-2.0) — .xlsx/.csv reading and writing, including formula import.
            </li>
            <li>
              <a className="underline text-ink" href="https://recharts.org">Recharts</a> (MIT) —
              the telemetry charts;{" "}
              <a className="underline text-ink" href="https://dexie.org">Dexie</a> (Apache-2.0)
              — IndexedDB run history;{" "}
              <a className="underline text-ink" href="https://zustand.docs.pmnd.rs">Zustand</a>{" "}
              (MIT) — state management.
            </li>
            <li>
              <a className="underline text-ink" href="https://nextjs.org">Next.js</a> /{" "}
              <a className="underline text-ink" href="https://react.dev">React</a> (MIT) — the
              app framework, and{" "}
              <a className="underline text-ink" href="https://www.rust-lang.org">Rust</a> +{" "}
              <a className="underline text-ink" href="https://github.com/wasm-bindgen/wasm-bindgen">
                wasm-bindgen
              </a>{" "}
              for the engine toolchain.
            </li>
          </ul>
          <p>
            <strong className="text-ink">What&apos;s custom-built for this site</strong>: the
            Rust engine crate — an Excel-formula parser and bytecode compiler/evaluator, the
            Evolutionary engine (real-coded GA with feasibility-lexicographic ranking), and the
            GRG-style nonlinear engine (augmented Lagrangian with spectral projected gradient
            descent and multistart) — plus the linear-coefficient extraction that feeds HiGHS,
            the telemetry/insights pipeline, and the entire workbench UI.
          </p>
        </Section>

        <Section title="Where is my data stored?">
          <p>
            Nowhere but your browser. The sheet lives in memory; run history lives in IndexedDB
            on your machine. There is no backend, no analytics on your model data, and the site
            works offline after first load. Clearing site data clears your run history.
          </p>
        </Section>

        <Section title="Who built this?">
          <p>
            EPICAC is built and maintained by{" "}
            <a
              className="underline text-ink"
              href={AUTHOR.linkedin}
              rel="me author"
              target="_blank"
            >
              {AUTHOR.name}
            </a>
            , a developer in {AUTHOR.location} ({AUTHOR.locationShort}), as a free, open-source
            personal project. The{" "}
            <a className="underline text-ink" href={AUTHOR.repo} target="_blank">
              full source is on GitHub
            </a>{" "}
            — issues and pull requests welcome. If EPICAC solved something for you, that&apos;s
            the best possible outcome (see: <a className="underline" href={SITE_URL}>the name</a>).
          </p>
        </Section>
      </div>
      <SiteFooter />
    </div>
  );
}
