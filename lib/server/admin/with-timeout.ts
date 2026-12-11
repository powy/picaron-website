// Gives up waiting for a call that may hang. It stops the waiting, not the call.

export function withTimeout<T>(pending: Promise<T>, milliseconds: number, what: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error(`${what} timed out`), { name: 'TimeoutError' })), milliseconds);
  });
  return Promise.race([pending, timeout]).finally(() => clearTimeout(timer));
}
