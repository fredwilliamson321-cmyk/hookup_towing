export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export class ApiClientError extends Error {
  status: number;
  payload: unknown;

  constructor(message: string, status: number, payload?: unknown) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.payload = payload;
  }
}

export type ApiRequestOptions = Omit<RequestInit, "body" | "method"> & {
  method?: HttpMethod;
  body?: unknown;
  /** Prevent hung UI and leaked fetches during network stalls. */
  timeoutMs?: number;
};

function getErrorMessage(payload: unknown, fallback: string) {
  if (payload && typeof payload === "object" && "error" in payload) {
    const maybeMessage = (payload as { error?: unknown }).error;
    if (typeof maybeMessage === "string" && maybeMessage.trim()) return maybeMessage;
  }
  return fallback;
}

function mergeAbortSignals(controller: AbortController, signal?: AbortSignal | null) {
  if (!signal) return () => undefined;
  if (signal.aborted) {
    controller.abort(signal.reason);
    return () => undefined;
  }

  const onAbort = () => controller.abort(signal.reason);
  signal.addEventListener("abort", onAbort, { once: true });
  return () => signal.removeEventListener("abort", onAbort);
}

export async function apiFetch<T>(url: string, options: ApiRequestOptions = {}): Promise<T> {
  const headers = new Headers(options.headers);
  const hasJsonBody = options.body !== undefined && !(options.body instanceof FormData);
  const controller = new AbortController();
  const cleanupAbortListener = mergeAbortSignals(controller, options.signal);
  const timeout = window.setTimeout(() => controller.abort(new DOMException("Request timed out", "TimeoutError")), options.timeoutMs ?? 15000);

  if (hasJsonBody && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");

  try {
    const response = await fetch(url, {
      cache: "no-store",
      ...options,
      headers,
      signal: controller.signal,
      body: hasJsonBody ? JSON.stringify(options.body) : (options.body as BodyInit | null | undefined),
    });

    const payload = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new ApiClientError(getErrorMessage(payload, `Request failed with ${response.status}.`), response.status, payload);
    }

    return payload as T;
  } catch (error) {
    if ((error as DOMException)?.name === "AbortError" || (error as DOMException)?.name === "TimeoutError") {
      throw new ApiClientError("The request timed out. Check your connection and try again.", 408);
    }
    throw error;
  } finally {
    window.clearTimeout(timeout);
    cleanupAbortListener();
  }
}

export function isAuthError(error: unknown) {
  return error instanceof ApiClientError && (error.status === 401 || error.status === 403);
}

export function apiErrorMessage(error: unknown, fallback = "Something went wrong.") {
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}
