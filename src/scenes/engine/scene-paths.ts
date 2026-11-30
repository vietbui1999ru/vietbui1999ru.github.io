/** True on the routes that run the 3D scene island: /sim/<name> and /sim-test, with or without the trailing slash. */
export function isScenePath(path: string): boolean {
  return path.startsWith("/sim/") || path === "/sim-test" || path.startsWith("/sim-test/");
}
