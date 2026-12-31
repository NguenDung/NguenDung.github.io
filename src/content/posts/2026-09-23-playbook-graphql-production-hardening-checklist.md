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
readingTime: 5
---

Konmachi — **SuiiKawaii** here! ☄️💙 GraphQL makes frontend iteration effortless, yet a single `/graphql` endpoint quietly breaks almost every assumption behind classic REST perimeter controls. In this playbook, we lock down production GraphQL APIs against schema leakage, query-complexity DoS, and field-level authorization bypasses.

![Suisei Intro](/assets/images/picoctf/suisei-3.gif)

---

## 1. Architecture & Threat Model

Unlike REST endpoints that map one URL and HTTP verb to one resource controller, GraphQL exposes an executable query graph over a single `POST /graphql` route. Traditional WAF rules keyed on path patterns (`/admin/*`, `/users/:id`) lose visibility into what the client actually invoked.

A production GraphQL service sits behind four distinct risk surfaces:

| Risk Surface | Attacker Leverage | Architectural Control |
|---|---|---|
| **Schema Discovery** | `__schema` introspection & `"Did you mean...?"` validation hints | Disable introspection in prod; mask field suggestions |
| **Resource Exhaustion** | Deep cyclic queries, alias amplification, query batch arrays | Depth limit, AST cost analysis, batch cap |
| **Authorization Drift** | Missing checks on nested edges (`Order.customer.taxId`) | Resolver-wrapper / domain-layer field authz |
| **Protocol Abuse** | Arbitrary ad-hoc queries & GET-based CSRF mutations | Trusted Documents (Persisted Queries) & POST-only JSON |

---

## 2. Failure Modes in Unhardened APIs

Three failure patterns account for the majority of real-world GraphQL incidents:

1. **Disabling introspection while leaving suggestions enabled.** Even when `__schema` is blocked, default GraphQL validation errors return messages like `Cannot query field "internalAuditLog" on type "Query". Did you mean "internalAuditLogs"?` Tools like Clairvoyance brute-force entire schemas from those hints alone.
2. **Alias and array-batch amplification.** Rate limiters that count HTTP requests (`100 req/min`) collapse when a single HTTP POST carries 250 aliased mutations (`m0: login(...) m1: login(...)`) or a JSON array of 50 batched operations—multiplying authentication brute-force or heavy SQL joins by orders of magnitude.
3. **Root-only authorization checks.** Teams guard `Query.invoice(id)` carefully, then forget that `Query.viewer.orders.edges.node.invoice` or `Subscription.invoiceUpdated` resolves the same `Invoice` object via a different graph edge without running the root guard.

---

## 3. Concrete Reference Implementation

### A. Disabling Introspection, Suggestions, and Cost Spikes

In Node/TypeScript (Apollo Server / `graphql-js`), combine explicit depth capping, AST complexity budgeting, and an error formatter that strips validation hints in production:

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
      return {
        message: "Query failed schema validation.",
        extensions: { code: "GRAPHQL_VALIDATION_FAILED" },
      };
    }
    return formattedError;
  },
});
```

### B. Enforcing Trusted Documents (Persisted Queries Allowlist)

Automatic Persisted Queries (APQ) alone still accept arbitrary queries on a cache miss (`PERSISTED_QUERY_NOT_FOUND` followed by a full query upload). For true production hardening, compile every frontend query at CI build time into an immutable manifest (`persisted-manifest.json`) and reject any operation hash outside that allowlist:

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

  // Never trust an inline query string in production even if an ID matches
  if (reqBody.query) {
    const digest = crypto.createHash("sha256").update(reqBody.query).digest("hex");
    if (digest !== docId) {
      throw new Error("QUERY_HASH_MISMATCH");
    }
  }

  return allowedQueries.get(docId)!;
}
```

### C. Object- and Field-Level Authorization Inside Resolvers

Authorization belongs at the **domain service or resolver boundary**, never solely in an edge middleware or root query. Wrapping sensitive fields with a shared policy check guarantees consistency across every traversal path:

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

---

## 4. Verification & Telemetry

Validate the hardened gateway inside a staging or local lab environment with deterministic `curl` probes before promoting to production:

```bash
# 1. Confirm introspection is blocked
curl -s -X POST https://api.staging.internal/graphql \
  -H "Content-Type: application/json" \
  -d '{"query":"{ __schema { types { name } } }"}' | jq .

# 2. Confirm ad-hoc unpersisted queries are rejected
curl -s -X POST https://api.staging.internal/graphql \
  -H "Content-Type: application/json" \
  -d '{"query":"{ viewer { email } }"}' | jq .
```

Expected response when both controls are active:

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

Log `operationName`, `persistedQueryId`, `complexityScore`, `viewer.id`, and `executionTimeMs` as structured JSON fields on every request. Unlike REST access logs where `POST /graphql` hides intent, operation-level telemetry lets SOC teams alert on sudden spikes in `GRAPHQL_VALIDATION_FAILED`, excessive alias counts, or repeated `FORBIDDEN` field errors from a single token or IP. Pair these logs with OpenTelemetry spans around each resolver so slow nested edges stand out immediately before they become availability incidents.

---

## 5. Production Hardening Checklist

- **Enforce `allowBatchedHttpRequests: false`** and cap alias counts per document (e.g., max 15 aliases) at the AST validation layer.
- **Serve GraphQL over `POST` with `application/json` only**, rejecting `GET` mutations and `text/plain` content types to eliminate simple CORS/CSRF vectors.
- **Compile Trusted Documents in CI** so production accepts registered query IDs only—no arbitrary inline queries from external clients.
- **Attach authorization policies directly to types/fields** and reuse request-scoped `DataLoader` instances so auth checks do not introduce N+1 database regressions.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/suihi.gif)
