// These suites write real records and files, so they must never run against production.
export function requireDevBranch() {
  const branch = process.env.NEON_BRANCH;
  if (!branch || branch === 'production') {
    throw Error(`Refusing to run against the "${branch ?? 'unknown'}" Neon branch. Run "neon checkout development" first.`);
  }
}
