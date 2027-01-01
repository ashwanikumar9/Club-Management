import { defineConfig } from "@playwright/test";
import sim from "./playwright.sim.config";

/** Photographs every screen with the games the simulation played. Run the simulation first. */
export default defineConfig({ ...sim, testMatch: /tour\.ts/ });
