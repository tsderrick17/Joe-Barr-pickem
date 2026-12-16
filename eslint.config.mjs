import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    // Playwright's disposable Next.js build used by the isolated browser suite.
    ".next-e2e/**",
    // The screenshot suite's disposable dev build.
    ".next-visual/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // The trophy-picture renderer is a standalone tool (browser code, its own dependency), not part of the app.
    "tools/**",
  ]),
  // Dates go through dateFormat() in src/lib/date-format.js, which builds each format once: building an Intl.DateTimeFormat costs about 75 µs and
  // using one about 2 µs, and toLocaleString with options builds one every call. The pool formats dates in loops (every game, every pick).
  {
    files: ["src/**/*.{js,jsx,ts,tsx}"],
    ignores: ["src/lib/date-format.js"],
    rules: {
      "no-restricted-syntax": ["error",
        { selector: "NewExpression[callee.object.name='Intl'][callee.property.name='DateTimeFormat']", message: "Use dateFormat() from src/lib/date-format.js: it builds each format once." },
        { selector: "CallExpression[callee.property.name=/^toLocale(Date|Time)?String$/][arguments.length=2][arguments.1.type='ObjectExpression'][arguments.1.properties.0.key.name=/^(timeZone|weekday|year|month|day|hour|minute)$/]", message: "Use dateFormat(locale, options).format(date) from src/lib/date-format.js: toLocaleString with options builds a new formatter every call." },
      ],
    },
  },
]);

export default eslintConfig;
