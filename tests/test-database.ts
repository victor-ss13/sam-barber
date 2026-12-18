// The tests erase their database: these checks protect every other one.

function address(url: string) {
  const { hostname, port, pathname } = new URL(url);
  return `${hostname.toLowerCase()}:${port || "5432"}${decodeURIComponent(pathname)}`;
}

export function safeTestDatabaseUrl(env: Record<string, string | undefined>) {
  const testUrl = env.TEST_DATABASE_URL;
  if (!testUrl) throw new Error("Tests need TEST_DATABASE_URL.");

  const { pathname, searchParams } = new URL(testUrl);
  // pg lets these parameters replace what the address says
  if (["host", "port", "dbname", "database"].some((name) => searchParams.has(name))) {
    throw new Error("TEST_DATABASE_URL must name the server and database in the address itself.");
  }
  if (!decodeURIComponent(pathname).endsWith("_test")) {
    throw new Error("Refusing to run: the database of TEST_DATABASE_URL must end in _test.");
  }
  if (env.DATABASE_URL && address(testUrl) === address(env.DATABASE_URL)) {
    throw new Error("Refusing to run: TEST_DATABASE_URL points to the same as DATABASE_URL.");
  }
  return testUrl;
}
