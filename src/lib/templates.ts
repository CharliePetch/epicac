// Template gallery: ready-to-solve models. Each is a cell map + model config,
// openable in the workbench or downloadable as .xlsx.

import {
  CellFormat,
  CellMap,
  ColWidthMap,
  EngineType,
  FormatMap,
  ModelConfig,
  TourStep,
  defaultModelConfig,
  defaultOptions,
} from "./types";
import { expandRefList } from "./refs";

export interface Template {
  id: string;
  name: string;
  engine: EngineType;
  tagline: string;
  description: string;
  cells: CellMap;
  config: Partial<ModelConfig>;
  tour: TourStep[];
  formats?: FormatMap;
  colWidths?: ColWidthMap;
}

/** Expand range-keyed format shorthand ("A3:D3": {...}) into per-cell formats. */
const F = (m: Record<string, CellFormat>): FormatMap => {
  const out: FormatMap = {};
  for (const [key, fmt] of Object.entries(m)) {
    for (const addr of expandRefList(key)) {
      out[addr] = { ...(out[addr] ?? {}), ...fmt };
    }
  }
  return out;
};

const hdr: CellFormat = { bold: true, fill: "gray" };
const title: CellFormat = { bold: true };

const base = (over: Partial<ModelConfig>): Partial<ModelConfig> => ({
  ...structuredClone(defaultModelConfig),
  options: { ...defaultOptions },
  ...over,
});

let tid = 1;
const con = (lhs: string, rel: ModelConfig["constraints"][0]["rel"], rhs = "") => ({
  id: `t${tid++}`,
  lhs,
  rel,
  rhs,
});

export const templates: Template[] = [
  {
    id: "product-mix",
    colWidths: { A: 150, F: 120, G: 110, H: 100 },
    formats: F({
      A1: title,
      "B3:D3": hdr,
      F4: title,
      G4: { bold: true, num: "usd" },
      "B5:D5": { num: "usd" },
      F6: hdr,
      H6: hdr,
      "F7:H9": { num: "int" },
    }),
    name: "Product mix",
    engine: "lp",
    tagline: "The classic LP: what to build with limited wood, labor, and metal.",
    description:
      "Three products compete for three scarce resources. Simplex finds the exact profit-maximizing production plan in milliseconds — and the sensitivity report shows which resource is worth paying for (shadow prices).",
    cells: {
      A1: "Product mix — maximize profit",
      B3: "Chairs", C3: "Tables", D3: "Desks",
      A4: "Units to make", B4: "0", C4: "0", D4: "0",
      A5: "Profit / unit", B5: "45", C5: "80", D5: "65",
      F4: "Total profit", G4: "=SUMPRODUCT(B4:D4,B5:D5)",
      F6: "used", H6: "capacity",
      A7: "Wood / unit", B7: "5", C7: "20", D7: "15", F7: "=SUMPRODUCT(B4:D4,B7:D7)", H7: "400",
      A8: "Labor / unit", B8: "10", C8: "15", D8: "12", F8: "=SUMPRODUCT(B4:D4,B8:D8)", H8: "450",
      A9: "Metal / unit", B9: "2", C9: "8", D9: "10", F9: "=SUMPRODUCT(B4:D4,B9:D9)", H9: "120",
    },
    config: base({
      objectiveCell: "G4",
      direction: "max",
      variableCells: "B4:D4",
      engine: "lp",
      constraints: [con("F7:F9", "<=", "H7:H9"), con("B4:D4", "int")],
    }),
    tour: [
      {
        title: "The situation",
        body: "A furniture shop makes chairs, tables, and desks. Each product earns a different profit but consumes scarce wood, labor, and metal. The question: how many of each should you build to earn the most?",
      },
      {
        title: "Decision variables — the cells the solver changes",
        body: "These blue-tinted cells (B4:D4) are the units to make. They start at 0; the solver is only allowed to change these. Everything else follows from them via formulas.",
        range: "B4:D4",
      },
      {
        title: "The objective — one formula to maximize",
        body: "G4 is =SUMPRODUCT(units, profit per unit) — total profit. The model is set to MAXIMIZE this cell. One cell, one number, one goal.",
        range: "G4",
      },
      {
        title: "Constraints — the reality check",
        body: "Column F computes resource usage from your production plan; column H holds each capacity. The constraint F7:F9 ≤ H7:H9 pairs them row by row: wood used ≤ 400, labor ≤ 450, metal ≤ 120. An 'int' constraint keeps units whole.",
        range: "F7:H9",
      },
      {
        title: "Run it — and read the report",
        body: "Hit Solve. Simplex LP proves the exact optimum in milliseconds. In the Results tab, look for constraints marked BINDING — those are your bottlenecks — and each shadow price tells you what one more unit of that resource would be worth. That's the insight Excel's Answer Report buries.",
      },
    ],
  },
  {
    id: "knapsack",
    colWidths: { A: 150 },
    formats: F({
      A1: title,
      "A3:D3": hdr,
      "C13:C14": title,
      D13: { bold: true, num: "int" },
      D14: { num: "int" },
      F14: title,
      G14: { bold: true, fill: "amber" },
    }),
    name: "Knapsack",
    engine: "ga",
    tagline: "Pack the best gear under a weight limit — binary choices.",
    description:
      "Eight items, one 15 kg pack. Solve with Evolutionary and open the Insights tab: the inclusion-frequency chart shows which items appear in essentially every good packing (take those) and which are coin-flips. Simplex LP proves the exact optimum for comparison.",
    cells: {
      A1: "Knapsack — max value under 15 kg",
      A3: "Item", B3: "Take?", C3: "Value", D3: "Weight",
      A4: "Tent", B4: "0", C4: "31", D4: "6",
      A5: "Stove", B5: "0", C5: "12", D5: "2",
      A6: "Water filter", B6: "0", C6: "14", D6: "3",
      A7: "Sleeping bag", B7: "0", C7: "25", D7: "5",
      A8: "Camera", B8: "0", C8: "18", D8: "4",
      A9: "Drone", B9: "0", C9: "32", D9: "9",
      A10: "First-aid kit", B10: "0", C10: "9", D10: "2",
      A11: "Snacks", B11: "0", C11: "7", D11: "1",
      C13: "Total value", D13: "=SUMPRODUCT(B4:B11,C4:C11)",
      C14: "Total weight", D14: "=SUMPRODUCT(B4:B11,D4:D11)", F14: "limit", G14: "15",
    },
    config: base({
      objectiveCell: "D13",
      direction: "max",
      variableCells: "B4:B11",
      engine: "ga",
      constraints: [con("D14", "<=", "G14"), con("B4:B11", "bin")],
    }),
    tour: [
      {
        title: "The situation",
        body: "Eight pieces of gear, one 15 kg pack. Every item has a value and a weight, and you can't take everything. This is the classic knapsack problem — the shape behind budgeting, cargo loading, and feature-prioritization decisions.",
      },
      {
        title: "Binary decisions — take it or leave it",
        body: "B4:B11 holds a 0/1 for each item. The 'bin' constraint makes these true yes/no switches — no half-tents allowed. Watch them flip when you solve.",
        range: "B4:B11",
      },
      {
        title: "Value up, weight capped",
        body: "D13 sums the value of taken items (maximize it); D14 sums their weight and must stay ≤ the 15 kg limit in G14. Both use SUMPRODUCT against your 0/1 choices.",
        range: "C13:G14",
      },
      {
        title: "Why Evolutionary?",
        body: "The genetic algorithm breeds a population of packings, keeps the fittest, and mutates its way to better ones. Watch the Results tab while it runs: 'best' climbs in jumps, and the diversity curve shows the population committing to a strategy.",
      },
      {
        title: "The payoff — Insights",
        body: "After solving, open the Insights tab. The inclusion-frequency chart shows which items appear in nearly ALL top packings (pack those first) and which are coin-flips. Then switch the engine to Simplex LP and re-solve — branch & bound proves the exact optimum for comparison.",
      },
    ],
  },
  {
    id: "sprint",
    colWidths: { A: 175 },
    formats: F({
      A1: title,
      "A3:I3": hdr,
      "A26:A32": title,
      D26: { bold: true, num: "int" },
      "D27:D30": { num: "int" },
      "G27:G29": { bold: true, fill: "amber" },
      D31: { fill: "green", num: "int" },
      D32: { fill: "green", italic: true, num: "2dp" },
    }),
    name: "Sprint prioritization",
    engine: "lp",
    tagline: "20 features, 3 team velocities, one sprint — what makes the cut?",
    description:
      "Front End, Back End, and Testing each have fixed velocity; every feature consumes points from all three. Maximize business value delivered, with a governance rule: at least 30% of committed points must be Product Health work. Simplex proves the optimal sprint — and the shadow prices tell you which team is the real bottleneck.",
    cells: {
      A1: "Sprint prioritization — max value within team velocities",
      A3: "Feature", B3: "Take?", C3: "Type", D3: "Value", E3: "FE pts", F3: "BE pts", G3: "Test pts", H3: "PH?", I3: "Total",
      A4: "Checkout revamp", B4: "0", C4: "Money Maker", D4: "21", E4: "8", F4: "8", G4: "5", H4: "0", I4: "=E4+F4+G4",
      A5: "Referral program", B5: "0", C5: "Money Maker", D5: "13", E5: "3", F5: "5", G5: "3", H5: "0", I5: "=E5+F5+G5",
      A6: "Premium tier", B6: "0", C6: "Money Maker", D6: "18", E6: "5", F6: "8", G6: "4", H6: "0", I6: "=E6+F6+G6",
      A7: "DB index cleanup", B7: "0", C7: "Product Health", D7: "8", E7: "0", F7: "6", G7: "2", H7: "1", I7: "=E7+F7+G7",
      A8: "Auth token rotation", B8: "0", C8: "Product Health", D8: "9", E8: "1", F8: "5", G8: "3", H8: "1", I8: "=E8+F8+G8",
      A9: "Error dashboards", B9: "0", C9: "Product Health", D9: "7", E9: "4", F9: "3", G9: "2", H9: "1", I9: "=E9+F9+G9",
      A10: "Ad placement engine", B10: "0", C10: "Money Maker", D10: "15", E10: "6", F10: "6", G10: "4", H10: "0", I10: "=E10+F10+G10",
      A11: "Flaky test purge", B11: "0", C11: "Product Health", D11: "6", E11: "0", F11: "1", G11: "8", H11: "1", I11: "=E11+F11+G11",
      A12: "Voice UI prototype", B12: "0", C12: "Prototype", D12: "5", E12: "6", F12: "3", G12: "2", H12: "0", I12: "=E12+F12+G12",
      A13: "Search relevance v2", B13: "0", C13: "Money Maker", D13: "14", E13: "4", F13: "7", G13: "4", H13: "0", I13: "=E13+F13+G13",
      A14: "Payment retry logic", B14: "0", C14: "Product Health", D14: "10", E14: "1", F14: "5", G14: "3", H14: "1", I14: "=E14+F14+G14",
      A15: "AI assistant spike", B15: "0", C15: "Prototype", D15: "8", E15: "5", F15: "6", G15: "3", H15: "0", I15: "=E15+F15+G15",
      A16: "Onboarding funnel", B16: "0", C16: "Money Maker", D16: "12", E16: "6", F16: "3", G16: "3", H16: "0", I16: "=E16+F16+G16",
      A17: "Legacy API sunset", B17: "0", C17: "Product Health", D17: "7", E17: "3", F17: "6", G17: "4", H17: "1", I17: "=E17+F17+G17",
      A18: "Mobile deep links", B18: "0", C18: "Money Maker", D18: "9", E18: "5", F18: "2", G18: "2", H18: "0", I18: "=E18+F18+G18",
      A19: "AR try-on prototype", B19: "0", C19: "Prototype", D19: "6", E19: "8", F19: "4", G19: "3", H19: "0", I19: "=E19+F19+G19",
      A20: "Rate limiter upgrade", B20: "0", C20: "Product Health", D20: "8", E20: "0", F20: "4", G20: "2", H20: "1", I20: "=E20+F20+G20",
      A21: "Churn-risk emails", B21: "0", C21: "Money Maker", D21: "11", E21: "3", F21: "4", G21: "2", H21: "0", I21: "=E21+F21+G21",
      A22: "Design system refresh", B22: "0", C22: "Prototype", D22: "7", E22: "7", F22: "1", G22: "3", H22: "0", I22: "=E22+F22+G22",
      A23: "Backup restore drills", B23: "0", C23: "Product Health", D23: "5", E23: "0", F23: "3", G23: "4", H23: "1", I23: "=E23+F23+G23",
      A26: "Sprint value", D26: "=SUMPRODUCT(B4:B23,D4:D23)",
      A27: "Front End load", D27: "=SUMPRODUCT(B4:B23,E4:E23)", F27: "≤ velocity", G27: "40",
      A28: "Back End load", D28: "=SUMPRODUCT(B4:B23,F4:F23)", F28: "≤ velocity", G28: "45",
      A29: "Testing load", D29: "=SUMPRODUCT(B4:B23,G4:G23)", F29: "≤ velocity", G29: "35",
      A30: "Points committed", D30: "=SUMPRODUCT(B4:B23,I4:I23)",
      A31: "Product Health pts", D31: "=SUMPRODUCT(B4:B23,H4:H23,I4:I23)",
      A32: "Health floor (30%)", D32: "=0.3*D30",
    },
    config: base({
      objectiveCell: "D26",
      direction: "max",
      variableCells: "B4:B23",
      engine: "lp",
      constraints: [
        con("D27:D29", "<=", "G27:G29"),
        con("D31", ">=", "D32"),
        con("B4:B23", "bin"),
      ],
    }),
    tour: [
      {
        title: "The situation",
        body: "Sprint planning, 20 candidate features, three teams — Front End, Back End, Testing — each with a fixed velocity. Every feature needs points from all three teams, business value varies wildly, and leadership wants systems kept healthy. What actually makes the sprint?",
      },
      {
        title: "Take it or punt it",
        body: "B4:B23 is a 0/1 per feature ('bin' constraint). A feature is all-or-nothing: you can't ship half a checkout revamp. Each row also carries its type, business value, and per-team point costs.",
        range: "B4:B23",
      },
      {
        title: "Three velocities, three bottleneck candidates",
        body: "D27:D29 total each team's committed points; G27:G29 hold velocities (40 / 45 / 35). A feature consumes ALL teams at once, so the scarcest team silently prices every decision — you'll find out which one when you solve.",
        range: "D27:G29",
      },
      {
        title: "The 30% health rule",
        body: "D31 counts committed Product Health points; D32 computes 30% of everything committed. The constraint D31 ≥ D32 has a moving right side — but both sides are linear in your choices, so Simplex handles it exactly. This is how governance rules become math.",
        range: "D30:D32",
      },
      {
        title: "Solve — then argue with data",
        body: "Hit Solve for the proven-optimal sprint. In Results, check which velocity is BINDING — its shadow price is the business value of one more point of that team's capacity (a hiring argument, quantified). Then try Evolutionary and open Insights: inclusion frequency shows which features make virtually every good sprint, and which are interchangeable.",
      },
    ],
  },
  {
    id: "portfolio",
    colWidths: { A: 150, C: 110, E: 110 },
    formats: F({
      A1: title,
      "A3:E3": hdr,
      "B4:B7": { num: "pct" },
      "A9:A11": title,
      C9: { bold: true, num: "2dp" },
      C10: { num: "2dp" },
      "F10:F11": { bold: true, fill: "amber" },
    }),
    name: "Portfolio allocation",
    engine: "grg",
    tagline: "Minimize risk for a target return — smooth nonlinear.",
    description:
      "Four asset classes, quadratic risk proxy, a floor on expected return, weights summing to 1. GRG Nonlinear descends to the efficient allocation; the telemetry shows the gradient dying as it converges, and the constraint report shows the return floor binding — as it should.",
    cells: {
      A1: "Portfolio — min risk, return ≥ 7.5%",
      A3: "Asset", B3: "Weight", C3: "Exp. return %", D3: "Volatility %", E3: "Risk contrib",
      A4: "US equity", B4: "0.25", C4: "9.5", D4: "16", E4: "=(B4*D4)^2",
      A5: "Intl equity", B5: "0.25", C5: "8", D5: "18", E5: "=(B5*D5)^2",
      A6: "Bonds", B6: "0.25", C6: "4.5", D6: "6", E6: "=(B6*D6)^2",
      A7: "Gold", B7: "0.25", C7: "6", D7: "14", E7: "=(B7*D7)^2",
      A9: "Risk (variance proxy)", C9: "=SUM(E4:E7)",
      A10: "Expected return", C10: "=SUMPRODUCT(B4:B7,C4:C7)", E10: "floor", F10: "7.5",
      A11: "Total weight", C11: "=SUM(B4:B7)", E11: "must equal", F11: "1",
    },
    config: base({
      objectiveCell: "C9",
      direction: "min",
      variableCells: "B4:B7",
      engine: "grg",
      constraints: [con("C10", ">=", "F10"), con("C11", "=", "F11"), con("B4:B7", "<=", "1")],
    }),
    tour: [
      {
        title: "The situation",
        body: "You're splitting money across four asset classes. Higher-return assets are more volatile, so the goal is the calmest portfolio that still earns at least 7.5% expected return. This is a miniature of Markowitz portfolio theory.",
      },
      {
        title: "The weights — fractions of your money",
        body: "B4:B7 are portfolio weights, starting at 25% each. They're continuous (any fraction works), bounded between 0 and 1 — this is what makes it a smooth, curved problem rather than a yes/no one.",
        range: "B4:B7",
      },
      {
        title: "A curved objective",
        body: "Each E-column cell computes (weight × volatility)² — a squared, nonlinear risk contribution. C9 sums them into the risk proxy being minimized. Squares mean curvature, and curvature means the LP engine can't touch this; it's GRG territory.",
        range: "E4:E7",
      },
      {
        title: "Two hard constraints",
        body: "Expected return C10 must reach the 7.5% floor, and the weights C11 must sum to exactly 1 (fully invested). Expect both to matter: risk-minimizing pulls toward bonds, and the return floor pulls back.",
        range: "C10:F11",
      },
      {
        title: "Watch the gradient die",
        body: "Solve and open Results: the gradient-norm curve falling toward zero IS convergence — the surface flattening under the solver's feet. Then check the constraint report: the return floor shows as BINDING, meaning you're paying exactly as much risk as 7.5% demands and no more.",
      },
    ],
  },
  {
    id: "staffing",
    colWidths: { A: 115 },
    formats: F({
      A1: title,
      "A3:D3": hdr,
      "D4:D10": { fill: "amber" },
      A12: title,
      C12: { bold: true, num: "int" },
    }),
    name: "Staff scheduling",
    engine: "lp",
    tagline: "Cover a weekly demand curve with 5-day shifts — integer LP.",
    description:
      "Each hire starts on some weekday and works five consecutive days. Meet every day's demand with the fewest people. A neat MIP where the answer is rarely what you'd guess by hand.",
    cells: {
      A1: "Staffing — min headcount, 5-day shifts",
      A3: "Day", B3: "Starts", C3: "On duty", D3: "Demand",
      A4: "Mon", B4: "0", C4: "=B4+B7+B8+B9+B10", D4: "17",
      A5: "Tue", B5: "0", C5: "=B5+B4+B8+B9+B10", D5: "13",
      A6: "Wed", B6: "0", C6: "=B6+B5+B4+B9+B10", D6: "15",
      A7: "Thu", B7: "0", C7: "=B7+B6+B5+B4+B10", D7: "19",
      A8: "Fri", B8: "0", C8: "=B8+B7+B6+B5+B4", D8: "14",
      A9: "Sat", B9: "0", C9: "=B9+B8+B7+B6+B5", D9: "16",
      A10: "Sun", B10: "0", C10: "=B10+B9+B8+B7+B6", D10: "11",
      A12: "Total staff", C12: "=SUM(B4:B10)",
    },
    config: base({
      objectiveCell: "C12",
      direction: "min",
      variableCells: "B4:B10",
      engine: "lp",
      constraints: [con("C4:C10", ">=", "D4:D10"), con("B4:B10", "int")],
    }),
    tour: [
      {
        title: "The situation",
        body: "A shop needs different staffing every day — busy Thursdays, quiet Sundays. Each hire works five consecutive days starting on some weekday. Hire as few people as possible while covering every day's demand.",
      },
      {
        title: "The variables — who starts when",
        body: "B4:B10 is the number of hires who START each weekday. A Monday starter works Mon–Fri; a Saturday starter works Sat–Wed. These are the only knobs, and 'int' keeps them whole people.",
        range: "B4:B10",
      },
      {
        title: "Coverage — the clever part",
        body: "Each 'On duty' formula sums the five start-days whose shift covers that day. Monday's coverage = starters from Thursday through Monday. This rolling-window structure is why the answer is hard to guess by hand.",
        range: "C4:D10",
      },
      {
        title: "Minimize headcount",
        body: "C12 is total staff — the sum of all starts — and it's being minimized subject to every day's coverage ≥ demand. Solve it: branch & bound explores the integer combinations and proves the minimum. Try raising Thursday's demand and re-solving to see the plan reshuffle.",
        range: "C12",
      },
    ],
  },
  {
    id: "diet",
    colWidths: { A: 135 },
    formats: F({
      A1: title,
      "A3:F3": hdr,
      "C4:C9": { num: "usd" },
      "A11:A14": title,
      C11: { bold: true, num: "usd" },
      "E12:E14": { italic: true, fill: "gray" },
      A16: { italic: true },
      C16: { bold: true, fill: "amber" },
    }),
    name: "Diet problem",
    engine: "lp",
    tagline: "Stigler's 1945 classic: cheapest diet meeting nutrition floors.",
    description:
      "Minimize daily food cost subject to calorie, protein, and fat requirements. The founding problem of linear programming — George Stigler solved it by hand in 1945; HiGHS does it before your finger leaves the mouse.",
    cells: {
      A1: "Diet — min cost, nutrition floors",
      A3: "Food", B3: "Servings", C3: "Cost", D3: "Calories", E3: "Protein", F3: "Fat",
      A4: "Oats", B4: "0", C4: "0.9", D4: "380", E4: "13", F4: "7",
      A5: "Chicken", B5: "0", C5: "2.4", D5: "420", E5: "32", F5: "10",
      A6: "Rice", B6: "0", C6: "0.6", D6: "350", E6: "7", F6: "1",
      A7: "Broccoli", B7: "0", C7: "1.1", D7: "55", E7: "4", F7: "0",
      A8: "Eggs", B8: "0", C8: "1.8", D8: "310", E8: "25", F8: "21",
      A9: "Milk", B9: "0", C9: "1.2", D9: "160", E9: "8", F9: "9",
      A11: "Total cost", C11: "=SUMPRODUCT(B4:B9,C4:C9)",
      A12: "Calories", C12: "=SUMPRODUCT(B4:B9,D4:D9)", E12: "≥ 2000, ≤ 2600",
      A13: "Protein", C13: "=SUMPRODUCT(B4:B9,E4:E9)", E13: "≥ 55",
      A14: "Fat", C14: "=SUMPRODUCT(B4:B9,F4:F9)", E14: "≤ 70",
      A16: "Max servings each", C16: "4",
    },
    config: base({
      objectiveCell: "C11",
      direction: "min",
      variableCells: "B4:B9",
      engine: "lp",
      constraints: [
        con("C12", ">=", "2000"),
        con("C12", "<=", "2600"),
        con("C13", ">=", "55"),
        con("C14", "<=", "70"),
        con("B4:B9", "<=", "C16"),
      ],
    }),
    tour: [
      {
        title: "The situation",
        body: "The founding problem of linear programming: feed yourself as cheaply as possible while meeting nutrition requirements. Economist George Stigler attacked it by hand in 1945; the simplex method later proved his guess was within 24 cents a year.",
      },
      {
        title: "Servings — the variables",
        body: "B4:B9 is how many servings of each food to eat daily. Continuous values are fine (1.7 servings of rice is legal), capped at 4 servings each so the answer isn't 'eat only oats'.",
        range: "B4:B9",
      },
      {
        title: "Cost down, nutrition floors up",
        body: "C11 totals daily cost — minimize it. C12–C14 compute calories, protein, and fat from your servings; constraints keep calories between 2000 and 2600, protein ≥ 55g, fat ≤ 70g.",
        range: "C11:E14",
      },
      {
        title: "The sensitivity report is the fun part",
        body: "Solve, then look at which nutrition constraints are BINDING. Each binding one has a shadow price — literally 'one more gram of required protein costs this much'. That's the economics hiding inside your grocery list. Try tightening the fat cap and watch the menu (and cost) shift.",
      },
    ],
  },
  {
    id: "wavy",
    colWidths: { A: 150, B: 130 },
    formats: F({
      A1: title,
      "A3:A4": title,
      A6: title,
      B6: { bold: true, num: "2dp" },
      A8: { italic: true, fill: "gray" },
    }),
    name: "Wavy landscape",
    engine: "ga",
    tagline: "A multimodal trap: watch GRG get stuck and Evolutionary escape.",
    description:
      "Maximize a rippled two-variable surface full of local optima. Run it with GRG Nonlinear (multistart 1) and it parks on whichever hill is nearest; run Evolutionary and watch the diversity chart as the population converges on the global peak. The clearest demo of why engine choice matters.",
    cells: {
      A1: "Wavy landscape — find the global peak",
      A3: "x", B3: "0.1",
      A4: "y", B4: "0.1",
      A6: "Height",
      B6: "=SIN(3*B3)*COS(2*B4) + 0.9*EXP(-((B3-1.2)^2+(B4+0.8)^2)) - 0.05*(B3^2+B4^2)",
      A8: "Search box: -3 ≤ x,y ≤ 3",
    },
    config: base({
      objectiveCell: "B6",
      direction: "max",
      variableCells: "B3:B4",
      engine: "ga",
      assumeNonNegative: false,
      constraints: [con("B3:B4", ">=", "-3"), con("B3:B4", "<=", "3")],
    }),
    tour: [
      {
        title: "The situation",
        body: "No business story here — this is a laboratory. The objective is a rippled two-variable surface with many local peaks and one global one. It exists to show you, viscerally, why choosing the right engine matters.",
      },
      {
        title: "Two variables, one wavy height",
        body: "x and y live in B3:B4, boxed between −3 and 3. B6 computes the 'height' at that point using sines, cosines, and a Gaussian bump — smooth everywhere, but full of hills.",
        range: "B3:B4",
      },
      {
        title: "Experiment 1 — the greedy climber",
        body: "Switch the engine to GRG Nonlinear and set Multistart to 1 in engine options. Solve a few times from different starting values in B3:B4. GRG walks uphill and parks on whichever hill is nearest — a LOCAL optimum. The gradient chart flatlines; it's convinced it's done.",
        range: "B6",
      },
      {
        title: "Experiment 2 — the population",
        body: "Now switch back to Evolutionary and solve. A whole population explores the box at once, so lucky explorers on the tallest hill pull everyone over. Watch the diversity curve collapse as the population agrees. Compare final objective values between the two experiments — that gap is the whole lesson.",
      },
    ],
  },
];
