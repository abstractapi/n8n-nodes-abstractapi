/** The products the node checks. One entry per product, with everything the node needs to know. */
export type ProductId = 'email' | 'phone' | 'ip';

/** One field of the simplified output: its key in the output, and where it is in the API's answer. */
export type SimplifiedField = { key: string; path: string };

export type Product = {
	id: ProductId;
	/** The name users see: the dashboard's and the docs' product name. */
	displayName: string;
	/** The n8n credential that holds this product's API key. */
	credentialName: string;
	/** The production REST endpoint. */
	url: string;
	/** The query parameter that carries one item. */
	param: string;
	/** What one item is: "email address". */
	noun: string;
	/** The noun with its article: "an email address". */
	aNoun: string;
	/** Upper bound of one item's length, to refuse junk before it costs a request. */
	maxItemLength: number;
	/** The docs page of the API's answer. */
	docsUrl: string;
	/** The simplified output: the main fields, under flat keys. */
	simplified: readonly SimplifiedField[];
};

export const PRODUCTS: Readonly<Record<ProductId, Product>> = {
	email: {
		id: 'email',
		displayName: 'Email Intelligence',
		credentialName: 'abstractApiEmailIntelligenceApi',
		url: 'https://emailreputation.abstractapi.com/v1/',
		param: 'email',
		noun: 'email address',
		aNoun: 'an email address',
		maxItemLength: 320,
		docsUrl: 'https://docs.abstractapi.com/api/email-reputation',
		simplified: [
			{ key: 'email_address', path: 'email_address' },
			{ key: 'suggested_correction', path: 'suggested_correction' },
			{ key: 'deliverability_status', path: 'email_deliverability.status' },
			{ key: 'deliverability_status_detail', path: 'email_deliverability.status_detail' },
			{ key: 'quality_score', path: 'email_quality.score' },
			{ key: 'is_free_email', path: 'email_quality.is_free_email' },
			{ key: 'is_disposable', path: 'email_quality.is_disposable' },
			{ key: 'address_risk_status', path: 'email_risk.address_risk_status' },
			{ key: 'domain_risk_status', path: 'email_risk.domain_risk_status' },
			{ key: 'total_breaches', path: 'email_breaches.total_breaches' },
		],
	},
	phone: {
		id: 'phone',
		displayName: 'Phone Intelligence',
		credentialName: 'abstractApiPhoneIntelligenceApi',
		url: 'https://phoneintelligence.abstractapi.com/v1/',
		param: 'phone',
		noun: 'phone number',
		aNoun: 'a phone number',
		// The API strips spaces, dashes, dots and parentheses and wants 7 to 15 digits.
		maxItemLength: 64,
		docsUrl: 'https://docs.abstractapi.com/api/phone-intelligence',
		simplified: [
			{ key: 'phone_number', path: 'phone_format.international' },
			{ key: 'is_valid', path: 'phone_validation.is_valid' },
			{ key: 'line_status', path: 'phone_validation.line_status' },
			{ key: 'is_voip', path: 'phone_validation.is_voip' },
			{ key: 'carrier', path: 'phone_carrier.name' },
			{ key: 'line_type', path: 'phone_carrier.line_type' },
			{ key: 'country', path: 'phone_location.country_name' },
			{ key: 'risk_level', path: 'phone_risk.risk_level' },
			{ key: 'total_breaches', path: 'phone_breaches.total_breaches' },
		],
	},
	ip: {
		id: 'ip',
		displayName: 'IP Intelligence',
		credentialName: 'abstractApiIpIntelligenceApi',
		url: 'https://ip-intelligence.abstractapi.com/v1/',
		param: 'ip_address',
		noun: 'IP address',
		aNoun: 'an IP address',
		// The longest IPv6 text form (IPv4-mapped) is 45 characters.
		maxItemLength: 45,
		docsUrl: 'https://docs.abstractapi.com/api/ip-intelligence',
		simplified: [
			{ key: 'ip_address', path: 'ip_address' },
			{ key: 'city', path: 'location.city' },
			{ key: 'region', path: 'location.region' },
			{ key: 'country', path: 'location.country' },
			{ key: 'timezone', path: 'timezone.name' },
			{ key: 'network', path: 'asn.name' },
			{ key: 'company', path: 'company.name' },
			{ key: 'is_vpn', path: 'security.is_vpn' },
			{ key: 'is_proxy', path: 'security.is_proxy' },
			{ key: 'is_tor', path: 'security.is_tor' },
			{ key: 'is_hosting', path: 'security.is_hosting' },
		],
	},
};

/** The customer dashboard, for error text that sends the user there. */
export const DASHBOARD = 'https://app.abstractapi.com';

/** The product a resource value names. */
export function productOf(resource: string): Product {
	const product = (PRODUCTS as Record<string, Product | undefined>)[resource];
	if (!product) throw new Error(`Unknown resource: ${resource}`);
	return product;
}

/** The simplified output of one answer: each field under its flat key, null when the answer has none. */
export function simplify(product: Product, data: Record<string, unknown>): Record<string, unknown> {
	const out: Record<string, unknown> = {};
	for (const { key, path } of product.simplified) {
		let value: unknown = data;
		for (const part of path.split('.')) {
			value =
				value !== null && typeof value === 'object'
					? (value as Record<string, unknown>)[part]
					: undefined;
		}
		out[key] = value === undefined ? null : value;
	}
	return out;
}
