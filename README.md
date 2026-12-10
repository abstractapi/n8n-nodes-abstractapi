# Abstract API node for n8n

Check email addresses, phone numbers and IP addresses with [Abstract API](https://www.abstractapi.com) in your n8n workflows: clean a list of leads, screen a sign-up, or enrich a contact before you send.

[n8n](https://n8n.io/) is a [fair-code licensed](https://docs.n8n.io/sustainable-use-license/) workflow automation platform.

- [Installation](#installation)
- [Operations](#operations)
- [Credentials](#credentials)
- [Usage](#usage)
- [Compatibility](#compatibility)
- [Resources](#resources)

## Installation

Follow the [installation guide](https://docs.n8n.io/integrations/community-nodes/installation/) in the n8n community nodes documentation. The package name is `@abstractapi/n8n-nodes-abstractapi`.

## Operations

| Resource | Action | What you get |
|---|---|---|
| Email Intelligence | Check an email address | Deliverability, quality score, free or disposable provider, address and domain risk, breaches |
| Phone Intelligence | Check a phone number | Validity, line status, carrier, line type, country, risk level, breaches |
| IP Intelligence | Check an IP address | City, region, country, timezone, network, company, and VPN, proxy, Tor or hosting use |

Each input item is one check, and each check uses one request on that product's plan.

**Simplify** is on by default and returns the main fields under flat keys, such as `deliverability_status` or `is_vpn`. Turn it off to get the API's full answer, described in the docs of [Email Intelligence](https://docs.abstractapi.com/api/email-reputation), [Phone Intelligence](https://docs.abstractapi.com/api/phone-intelligence) and [IP Intelligence](https://docs.abstractapi.com/api/ip-intelligence).

The node also works as a tool for n8n's AI Agent.

## Credentials

Each product has its own API key, so the node has one credential per product: **Abstract API Email Intelligence API**, **Abstract API Phone Intelligence API** and **Abstract API IP Intelligence API**.

1. Sign up or log in at [app.abstractapi.com](https://app.abstractapi.com). Every product has a free plan.
2. Open the product and copy its API key.
3. In n8n, create the matching credential and paste the key.

Testing a credential checks one sample item, which uses one request on your plan. The node sends the key in the `Authorization` header, never in the URL.

## Usage

- **Rate limits.** If the API answers that you are over your plan's rate limit, the node waits as long as the API asks, up to a minute, and tries again, up to 3 tries in all. A free plan allows 1 request per second.
- **Errors.** Turn on **Continue On Fail** in the node's settings to keep a workflow running when an item is refused. The item then comes out with `error`, `code` and `input`. The codes are `invalid_input`, `validation_error`, `unauthorized`, `key_whitelist`, `quota_reached`, `plan_limit_reached`, `payment_required`, `too_many_requests`, `network_error` and `http_<status>`.
- **Whitelists.** If your API key has a domain or IP whitelist, add the address your n8n instance calls from.

## Compatibility

Built with `@n8n/node-cli` 1.5 and tested with the current n8n release. It has no run-time dependencies.

## Resources

- [Abstract API docs](https://docs.abstractapi.com)
- [n8n community nodes documentation](https://docs.n8n.io/integrations/#community-nodes)
- Support: [support@abstractapi.com](mailto:support@abstractapi.com)
