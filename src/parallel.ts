/** Bounded queue scheduler. Each task invokes a separate Rust blocking worker. */
export function workerLimit(logicalProcessors: number): number {
  return Math.max(1, Math.min(8, Number.isFinite(logicalProcessors) ? Math.floor(logicalProcessors) : 1));
}

export async function runParallel<T, R>(
  items: readonly T[],
  limit: number,
  execute: (item: T) => Promise<R>,
  onSettled: (item: T, result: PromiseSettledResult<R>) => void,
): Promise<PromiseSettledResult<R>[]> {
  const results: PromiseSettledResult<R>[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      // JavaScript executes this assignment synchronously before any await.
      const index = next++;
      const item = items[index];
      let result: PromiseSettledResult<R>;
      try {
        result = { status: 'fulfilled', value: await execute(item) };
      } catch (reason) {
        result = { status: 'rejected', reason };
      }
      results[index] = result;
      onSettled(item, result);
    }
  }
  await Promise.all(Array.from({ length: Math.min(items.length, workerLimit(limit)) }, () => worker()));
  return results;
}
