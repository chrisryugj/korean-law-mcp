/** Keep fetch's total deadline and caller cancellation active during bounded body reads. */
import { combineAbortSignals, runWithRequestContext } from "./session-state.js"

type OnBody = (body?: Uint8Array) => void
const contexts = new WeakMap<Response, { signal?: AbortSignal; deadlineAt: number; onBody?: OnBody }>()

/** A missing body releases waiters after an interrupted or partial read. */
export function bindResponseContext(response: Response, signal: AbortSignal | undefined, deadlineAt: number, onBody?: OnBody): Response {
  contexts.set(response, { signal, deadlineAt, onBody })
  return response
}

export function noteBodyRead(response: Response, body?: Uint8Array): void {
  contexts.get(response)?.onBody?.(body)
}

export async function withResponseContext<T>(response: Response, work: () => Promise<T>): Promise<T> {
  const context = contexts.get(response)
  if (!context) return work()
  const controller = new AbortController()
  const timeout = () => controller.abort(new Error("Request timeout while reading upstream response body."))
  const remaining = context.deadlineAt - Date.now()
  const timer = remaining > 0 ? setTimeout(timeout, remaining) : undefined
  if (remaining <= 0) timeout()
  try {
    return await runWithRequestContext({ signal: combineAbortSignals(context.signal, controller.signal) }, work)
  } finally {
    clearTimeout(timer)
  }
}
