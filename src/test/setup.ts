import "@testing-library/jest-dom/vitest";
import { configure } from "@testing-library/react";

// Screens here do real work on every change (roadmap lookups, validation), and the suite runs many
// files in parallel. One second is too tight on a busy 8 GB machine, so wait up to five.
configure({ asyncUtilTimeout: 5000 });
