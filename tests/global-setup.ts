import type { TestProject } from "vitest/node";
import { rebuildDatabase } from "./database";

// Runs in the main process, which still has the original environment
export default async function setup(project: TestProject) {
  await rebuildDatabase(project.config.env.TEST_DATABASE_URL as string);
}
