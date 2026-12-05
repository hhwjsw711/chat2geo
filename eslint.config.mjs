import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

const eslintConfig = [
  ...nextCoreWebVitals,
  ...nextTypescript,
  {
    rules: {
      "@typescript-eslint/no-unused-vars": "error",
      "@typescript-eslint/no-explicit-any": "error",
      "react/display-name": "error",
      "react-hooks/exhaustive-deps": "error",
      "react-hooks/set-state-in-effect": "off",
      "react-hooks/refs": "off",
      "react-hooks/purity": "off",
      "prefer-const": "error",
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "@google/earthengine",
              message:
                "Do not statically import @google/earthengine; use lazyEe() from @/lib/geospatial/gee/load-ee.",
            },
          ],
        },
      ],
    },
  },
];

export default eslintConfig;
