export function createMainThreadYielder(budgetMs = 10) {
  let deadline = performance.now() + budgetMs;
  const yieldIfNeeded = async (isCancelled: () => boolean) => {
    if (performance.now() < deadline) return;
    await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
    if (isCancelled()) throw new DOMException("Map build cancelled", "AbortError");
    deadline = performance.now() + budgetMs;
  };
  return Object.assign(yieldIfNeeded, {
    due: () => performance.now() >= deadline,
  });
}
