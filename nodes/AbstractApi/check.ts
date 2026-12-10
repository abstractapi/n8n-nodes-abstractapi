import { DASHBOARD, type Product } from './products';

/**
 * One item's check: one request to the product's REST API, retried after a 429. The node gives the
 * transport (n8n's authenticated request) and the wait, so this file runs without n8n in the tests.
 * The codes and texts are the same as `@abstractapi/cli` and the Abstract API MCP server.
 */

/** What the transport gives back: the API's answer, whatever its status. */
export type ApiAnswer = {
	statusCode: number;
	headers: Record<string, unknown>;
	body: unknown;
};

export type Refusal = {
	code: string;
	message: string;
	/** The HTTP status, when the API answered. */
	httpCode?: number;
};

export type CheckResult =
	| { ok: true; data: Record<string, unknown> }
	| { ok: false; refusal: Refusal };

/** The tries one item gets when the product answers 429. */
export const MAX_TRIES = 3;
/** The wait after a 429 that names none: a free plan allows 1 request per second. */
const DEFAULT_RETRY_AFTER_S = 1;
/** The longest `Retry-After` the node waits for. A longer one ends the item's tries at once. */
const MAX_RETRY_AFTER_S = 60;

/** Check one item. Never throws: a failure comes back as a refusal with our code and text. */
export async function checkItem(
	product: Product,
	item: string,
	send: (item: string) => Promise<ApiAnswer>,
	wait: (ms: number) => Promise<void>,
): Promise<CheckResult> {
	// Refused before it costs a request: empty, or longer than any valid item.
	if (item.length === 0 || item.length > product.maxItemLength)
		return refused(
			'invalid_input',
			`This is not ${product.aNoun}. Nothing was checked and it does not use a request.`,
		);

	for (let tries = 1; ; tries++) {
		let answer: ApiAnswer;
		try {
			answer = await send(item);
		} catch (error) {
			return refused(
				'network_error',
				isTimeout(error)
					? `${product.displayName} did not answer in time. Try it again in a minute.`
					: `Could not reach ${product.displayName}. Check the network connection of your n8n instance, then try again.`,
			);
		}

		if (answer.statusCode >= 200 && answer.statusCode < 300) {
			const data = answer.body;
			if (data && typeof data === 'object' && !Array.isArray(data))
				return { ok: true, data: data as Record<string, unknown> };
			return { ok: false, refusal: refusal(product, answer.statusCode, undefined) };
		}

		const error = apiError(answer.body);
		// The code decides, not the status: only a 429 with no other code is the rate limit.
		if (
			answer.statusCode === 429 &&
			(error?.code === undefined || error.code === 'too_many_requests')
		) {
			const retryAfter = retryAfterSeconds(answer.headers);
			if (tries >= MAX_TRIES || retryAfter > MAX_RETRY_AFTER_S) break;
			await wait(retryAfter * 1000);
			continue;
		}
		return { ok: false, refusal: refusal(product, answer.statusCode, error) };
	}
	return refused(
		'too_many_requests',
		`${product.displayName} refused this ${product.noun} after ${MAX_TRIES} tries, to keep your plan's rate limit. ` +
			'It does not use a request. Try it again in a moment.',
		429,
	);
}

function refused(code: string, message: string, httpCode?: number): CheckResult {
	return { ok: false, refusal: { code, message, httpCode } };
}

/** The parts of an API error body the refusal reads: its code, and whether a whitelist refused the key. */
type ApiError = { code?: string; whitelist: boolean };

/**
 * Our code and text for a refused item, by the API's error code, never the API's own body.
 * `quota_reached`, `plan_limit_reached` and `PLAN_LIMIT_REACHED` mean the plan's requests are used
 * up, and `payment_required` means the plan does not include the request.
 */
function refusal(product: Product, status: number, error: ApiError | undefined): Refusal {
	const name = product.displayName;
	switch (error?.code) {
		case 'quota_reached':
		case 'plan_limit_reached':
		case 'PLAN_LIMIT_REACHED':
			return {
				code: error.code === 'quota_reached' ? 'quota_reached' : 'plan_limit_reached',
				message: `Your ${name} plan has no requests left. See your plan in the dashboard at ${DASHBOARD}.`,
				httpCode: status,
			};
		case 'payment_required':
			return {
				code: 'payment_required',
				message: `Your ${name} plan does not include this request.`,
				httpCode: status,
			};
		case 'unauthorized':
			return {
				code: 'unauthorized',
				message: `${name} refused the API key in your Abstract API ${name} credential. Check the key in the dashboard at ${DASHBOARD}.`,
				httpCode: status,
			};
		case 'validation_error':
			if (error.whitelist)
				return {
					code: 'key_whitelist',
					message:
						`Your ${name} API key has a domain and IP whitelist that refuses requests from your n8n instance. ` +
						`Check the key's whitelist in the dashboard at ${DASHBOARD}.`,
					httpCode: status,
				};
			return {
				code: 'validation_error',
				message: `${name} refused this ${product.noun} as not valid input.`,
				httpCode: status,
			};
		default:
			return {
				code: `http_${status}`,
				message: `${name} did not answer (HTTP ${status}). Try it again in a minute.`,
				httpCode: status,
			};
	}
}

/**
 * The APIs refuse a whitelisted key with `validation_error` and
 * `details.origin: ["Not allowed by domain whitelisting."]` or
 * `details.ip_address: ["Not allowed by IP whitelisting."]`. The code alone is not enough: IP
 * Intelligence refuses a bad input as `details.ip_address: ["Invalid IP Address."]`.
 */
function apiError(body: unknown): ApiError | undefined {
	const error = (
		body as { error?: { code?: unknown; details?: Record<string, unknown> } } | undefined
	)?.error;
	const code = error?.code;
	if (typeof code !== 'string') return undefined;
	const details = error?.details;
	const whitelist = [details?.origin, details?.ip_address].some(
		(messages) =>
			Array.isArray(messages) &&
			messages.some((m) => typeof m === 'string' && /whitelisting/i.test(m)),
	);
	return { code, whitelist };
}

function retryAfterSeconds(headers: Record<string, unknown>): number {
	const header = Object.entries(headers).find(
		([name]) => name.toLowerCase() === 'retry-after',
	)?.[1];
	const seconds = Number(Array.isArray(header) ? header[0] : (header ?? Number.NaN));
	return Number.isFinite(seconds) && seconds >= 0 ? seconds : DEFAULT_RETRY_AFTER_S;
}

/**
 * n8n wraps a transport error in a `NodeApiError` that replaces the message with its own text ("The
 * connection timed out…", "The connection was aborted…") and keeps the original error in `cause` and
 * its message in `messages`. Read all of them: the node sets a timeout, so an aborted call is one.
 */
function isTimeout(error: unknown): boolean {
	const { code, message, messages, cause } = (error ?? {}) as {
		code?: unknown;
		message?: unknown;
		messages?: unknown;
		cause?: { code?: unknown; message?: unknown };
	};
	const codes = [code, cause?.code];
	if (codes.some((c) => c === 'ECONNABORTED' || c === 'ETIMEDOUT')) return true;
	const texts = [message, cause?.message, ...(Array.isArray(messages) ? messages : [])];
	return texts.some((t) => typeof t === 'string' && /time(d)? ?out|aborted/i.test(t));
}
