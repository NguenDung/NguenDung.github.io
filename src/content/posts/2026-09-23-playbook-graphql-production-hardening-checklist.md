---
title: "Production GraphQL Hardening: Persisted Queries, Depth & Field Authz"
description: "Locking down introspection, batching, and resolver authorization in production — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2026-09-14"
slug: "playbook-graphql-production-hardening-checklist"
category: "Playbooks"
difficulty: "Intermediate"
tags: ["playbook", "web", "graphql", "api-security"]
featured: false
comments: true
readingTime: 6
---

A classic WAF sits comfortably in front of a REST API because `DELETE /api/v1/users/42` tells you both the HTTP verb and the target resource right in the access log. Put GraphQL behind that same gateway and every read, mutation, and deeply nested join collapses into `POST /graphql`—almost always returning `200 OK`, even when half the resolvers threw authorization errors.

Because GraphQL exposes an executable query graph rather than fixed endpoints, hardening it in production means enforcing controls at the AST parser, trusted-document allowlist, and resolver boundary rather than relying on URL-level perimeter rules.

![Suisei Intro](/assets/images/picoctf/suisei-2.gif)

---

## Why REST Perimeter Assumptions Break on `/graphql`

Traditional API gateways expect one route per resource controller and clear `4xx` status codes on rejection. GraphQL subverts both assumptions: one HTTP request can execute multiple root fields, traverse cyclic relationships (`User -> Organization -> Members -> Organization`), and return partial `data` alongside an `errors` array inside an HTTP `200` response.

| Risk Surface | Attacker Leverage | Architectural Control |
|---|---|---|
| **Schema Discovery** | `__schema` introspection & `"Did you mean...?"` validation hints | Disable introspection in prod; mask field suggestions |
| **Resource Exhaustion** | Deep cyclic queries, alias amplification, query batch arrays | Depth limit, alias cap, AST cost analysis, batch cap |
| **Authorization Drift** | Missing checks on nested edges (`Order.customer.taxId`) | Resolver-wrapper / domain-layer field authz + `DataLoader` |
| **Protocol Abuse** | Arbitrary ad-hoc queries & `GET`/simple-CORS CSRF mutations | Trusted Documents allowlist & `POST application/json` only |

```text
Client POST /graphql (application/json, no batch arrays)
   |
   v
[1. Trusted Document Gate] --> SHA-256 / docId in CI manifest? (Else 403)
   |
   v
[2. Parser & AST Guards]   --> No __schema, depth <= 6, aliases <= 15, cost <= 1200
   |
   v
[3. Resolver + DataLoader] --> Field/object policy wrapper checks ctx.viewer
```

---

## Subtle GraphQL Failure Modes in Production

Four real-world misconfigurations account for most production GraphQL incidents:

1. **Introspection disabled, field suggestions left on.** Even when `__schema` and `__type` are blocked, `graphql-js` validation runs a Levenshtein distance helper on unknown field names and replies: `Cannot query field "internalAudit" on type "Query". Did you mean "internalAuditLogs"?` Automated tools such as Clairvoyance reconstruct entire production schemas purely from those validation hints.
2. **Depth limits bypassed via aliases and fragments.** A query like `{ a0: login(...) a1: login(...) ... a250: login(...) }` has depth 1—passing `depthLimit(6)` effortlessly—while multiplying credential stuffing or expensive bcrypt checks by 250 inside a single HTTP request that counts as "1 hit" in an IP rate limiter. Repeated named fragments (`...FragA`) can similarly explode AST evaluation unless complexity rules expand fragments cleanly.
3. **Root-only authorization checks and subscription leaks.** Teams guard `Query.invoice(id)` carefully, then forget that `Query.viewer.orders.edges.node.invoice` or `Subscription.invoiceUpdated` resolves the exact same `Invoice` type through a different edge without hitting the root guard.
4. **Simple-request CSRF on `GET` or `text/plain`.** Allowing mutations over `GET /graphql?query=...` or failing to require `application/json` (with `csrfPrevention: true`) lets an external webpage fire mutations using standard browser credentials without triggering a CORS preflight.

---

## Hardening the Gateway and Resolver Layer

### Disabling Introspection, Suggestions, and Cost Spikes

In Node/TypeScript (`@apollo/server` + `graphql-js`), stack `NoSchemaIntrospectionCustomRule` with depth capping, AST complexity budgeting, `allowBatchedHttpRequests: false`, `csrfPrevention: true`, and an error formatter that strips field suggestions in production:

```typescript
import depthLimit from "graphql-depth-limit";
import { createComplexityLimitRule } from "graphql-validation-complexity";
import { NoSchemaIntrospectionCustomRule } from "graphql";
import { ApolloServer } from "@apollo/server";

const isProd = process.env.NODE_ENV === "production";

export const server = new ApolloServer({
  schema,
  introspection: !isProd,
  allowBatchedHttpRequests: false,
  csrfPrevention: true,
  validationRules: [
    ...(isProd ? [NoSchemaIntrospectionCustomRule] : []),
    depthLimit(6),
    createComplexityLimitRule(1200, {
      scalarCost: 1,
      objectCost: 5,
      listFactor: 10,
    }),
  ],
  formatError: (formattedError) => {
    if (isProd && formattedError.extensions?.code === "GRAPHQL_VALIDATION_FAILED") {
      // Strips "Did you mean ...?" hints and internal stack traces
      return {
        message: "Query failed schema validation.",
        extensions: { code: "GRAPHQL_VALIDATION_FAILED" },
      };
    }
    return formattedError;
  },
});
```

Keep two practical subtleties in mind before shipping these defaults. First, `depthLimit(6)` and `createComplexityLimitRule` do **not** automatically cap flat alias floods on cheap scalar fields unless you also enforce a custom AST visitor counting `FieldNode` aliases (e.g., rejecting documents with more than 15 aliases), nor do they stop a client from passing `first: 50000` to a Relay connection unless your resolver clamps pagination arguments (`Math.min(args.first ?? 25, 100)`). Second, when deploying Trusted Documents, keep the last several release manifests active in `persisted-manifest.json` during rollouts so open browser tabs or mobile clients don't break mid-deployment when a new frontend bundle ships.

### Enforcing Trusted Documents (Not Just APQ)

Teams often enable **Automatic Persisted Queries (APQ)** thinking it blocks arbitrary queries. By design, APQ is a bandwidth optimization: on a cache miss (`PERSISTED_QUERY_NOT_FOUND`), the client simply re-sends the full query text along with its hash, and the server caches it. An attacker can run arbitrary queries in two requests.

For real hardening, extract every legitimate frontend operation at CI build time into an immutable `persisted-manifest.json` and reject any unknown operation hash—or any unapproved inline `query`—at the gateway:

```typescript
import crypto from "node:crypto";
import manifest from "./persisted-manifest.json";

const allowedQueries = new Map<string, string>(Object.entries(manifest));

export function resolveTrustedDocument(reqBody: {
  id?: string;
  query?: string;
  extensions?: { persistedQuery?: { sha256Hash?: string } };
}): string {
  const docId = reqBody.id ?? reqBody.extensions?.persistedQuery?.sha256Hash;

  if (!docId || !allowedQueries.has(docId)) {
    throw new Error("PERSISTED_QUERY_NOT_ALLOWED");
  }

  // Reject mismatched inline queries even if a valid docId is supplied
  if (reqBody.query) {
    const digest = crypto.createHash("sha256").update(reqBody.query).digest("hex");
    if (digest !== docId) {
      throw new Error("QUERY_HASH_MISMATCH");
    }
  }

  return allowedQueries.get(docId)!;
}
```

### Object- and Field-Level Authorization with `DataLoader`

Authorization belongs at the **domain service or resolver boundary**, never solely at the root `Query` field. Wrapping sensitive edges with a shared policy guard guarantees identical enforcement regardless of which parent path reached the object:

```typescript
type Viewer = { id: string; orgId: string; role: "member" | "admin" };

export function requireOrgMember<TParent extends { orgId: string }, TArgs, TResult>(
  resolver: (parent: TParent, args: TArgs, ctx: { viewer: Viewer }) => TResult
) {
  return (parent: TParent, args: TArgs, ctx: { viewer: Viewer | null }) => {
    if (!ctx.viewer) {
      throw new Error("UNAUTHENTICATED");
    }
    if (parent.orgId !== ctx.viewer.orgId && ctx.viewer.role !== "admin") {
      throw new Error("FORBIDDEN");
    }
    return resolver(parent, args, { viewer: ctx.viewer });
  };
}
```

Always instantiate per-request `DataLoader` caches inside `context` so repeating `requireOrgMember` across 100 list items batches underlying permission lookups instead of causing an N+1 database bottleneck. Just as importantly, never cache `DataLoader` instances across different HTTP requests or WebSocket connections: a shared loader leaks authorized objects from one `viewer` session straight into another user's graph traversal.

---

## Probing & Verifying the Hardened Endpoint

Before promoting to production, run deterministic `curl` checks against staging to verify introspection blocking, field-suggestion masking, batch rejection, and Trusted Document enforcement:

```bash
# 1. Confirm introspection is blocked
curl -s -X POST https://api.staging.internal/graphql \
  -H "Content-Type: application/json" \
  -d '{"query":"{ __schema { types { name } } }"}' | jq .

# 2. Confirm "Did you mean" hints are masked on typos (if inline queries are enabled in dev/staging)
curl -s -X POST https://api.staging.internal/graphql \
  -H "Content-Type: application/json" \
  -d '{"query":"{ viwer { id } }"}' | jq -r '.errors[0].message'

# 3. Confirm JSON array batching is rejected
curl -s -X POST https://api.staging.internal/graphql \
  -H "Content-Type: application/json" \
  -d '[{"query":"{ health }"},{"query":"{ health }"}]' | jq .
```

When Trusted Documents are enforced in production, any ad-hoc query returns a clean denial:

```json
{
  "errors": [
    {
      "message": "PERSISTED_QUERY_NOT_ALLOWED",
      "extensions": { "code": "FORBIDDEN" }
    }
  ]
}
```

---

## Observability & Detection in Production

- **Log operation-level metadata on every request:** Emit structured JSON logs containing `operationName`, `persistedQueryId`, `complexityScore`, `aliasCount`, `viewer.id`, and `errors[].extensions.code` so `/graphql` stops being a blind spot in your SIEM.
- **Alert on schema-enumeration patterns:** Spikes in `GRAPHQL_VALIDATION_FAILED`, `PERSISTED_QUERY_NOT_ALLOWED`, or repeated `FORBIDDEN` field errors from one bearer token or IP range indicate active graph probing.
- **Keep `GET` and `text/plain` disabled:** Pair `csrfPrevention: true` with strict `Content-Type: application/json` validation at the reverse proxy.
- **Audit resolver coverage in CI:** Write schema tests asserting that every field returning tenant-owned types passes through your authorization wrapper—including `Subscription` resolvers.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/ringo.gif)
