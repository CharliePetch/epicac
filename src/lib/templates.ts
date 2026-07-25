// Template gallery: ready-to-solve models. Each is a cell map + model config,
// openable in the workbench or downloadable as .xlsx.

import { CellMap, EngineType, ModelConfig, defaultModelConfig, defaultOptions } from "./types";

export interface Template {
  id: string;
  name: string;
  engine: EngineType;
  tagline: string;
  description: string;
  cells: CellMap;
  config: Partial<ModelConfig>;
}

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
  },
  {
    id: "knapsack",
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
  },
  {
    id: "portfolio",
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
  },
  {
    id: "staffing",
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
  },
  {
    id: "diet",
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
  },
  {
    id: "wavy",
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
  },
];
