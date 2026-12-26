import { createInterface } from "node:readline/promises";
import { getDb, getPool } from "@/server/db/client";
import { initDemo, type InitResult } from "@/server/demo/init";
import { getEnv } from "@/server/env";
import { describeError } from "@/server/log";

const answers: Record<InitResult, string> = {
  done: "The database is prepared for the demo, with the example loaded.",
  demo_off: "DEMO_MODE is not on: nothing was changed.",
  not_interactive: "This command only runs in an interactive terminal: nothing was changed.",
  name_differs: "The name differs: nothing was changed.",
};

async function main() {
  const { DATABASE_URL } = getEnv();
  const interactive = process.stdin.isTTY === true && process.stdout.isTTY === true;
  const ask = async (question: string) => {
    const lines = createInterface({ input: process.stdin, output: process.stdout });
    try {
      return await lines.question(question);
    } finally {
      lines.close();
    }
  };
  const terminal = { interactive, ask, print: (line: string) => console.log(line) };
  const result = await initDemo(getDb(), DATABASE_URL, terminal, new Date());
  console.log(answers[result]);
  if (result !== "done") process.exitCode = 1;
  await getPool().end();
}

main().catch((error) => {
  // A database error message would show data: only its name and code
  const isQueryError = error instanceof Error && error.message.startsWith("Failed query");
  console.error(isQueryError ? describeError(error) : error.message);
  process.exit(1);
});
