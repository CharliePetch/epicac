// Site-wide identity constants — single source of truth for SEO/branding.
// When a custom domain lands, update SITE_URL and redeploy.

export const SITE_URL = "https://epicac-petch2.vercel.app";
export const SITE_NAME = "EPICAC";
export const SITE_TAGLINE = "Every Problem Is Constraints And Cells";

export const AUTHOR = {
  name: "Charlie Petch",
  location: "Connecticut",
  locationShort: "CT",
  linkedin: "https://www.linkedin.com/in/charliepetch/",
  github: "https://github.com/CharliePetch",
  repo: "https://github.com/CharliePetch/epicac",
};

export const SITE_DESCRIPTION =
  "EPICAC is a free online solver — an Excel Solver alternative that runs entirely in your browser. " +
  "Linear programming (Simplex/HiGHS), integer, GRG nonlinear, and evolutionary optimization with live " +
  "telemetry, sensitivity reports, and run insights. No signup, no upload: your data never leaves your machine. " +
  `Built in Connecticut by ${AUTHOR.name}.`;

export const SITE_KEYWORDS = [
  "free online solver",
  "online solver",
  "solver online free",
  "excel solver online",
  "excel solver alternative",
  "free excel solver",
  "linear programming solver",
  "LP solver online",
  "integer programming solver",
  "MIP solver",
  "GRG nonlinear solver",
  "evolutionary solver",
  "genetic algorithm optimizer",
  "simplex method solver",
  "optimization tool free",
  "spreadsheet optimizer",
  "browser optimization tool",
  "sensitivity analysis shadow prices",
  "EPICAC",
  "Charlie Petch",
  "Charlie Petch CT",
  "Charlie Petch Connecticut",
];
