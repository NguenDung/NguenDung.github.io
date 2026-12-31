---
title: "Root-Me — GraphQL Introspection, Query Depth & Field Authorization"
description: "Enforcing per-resolver access control, persisted queries, and depth budgets — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2023-03-14"
slug: "rootme-graphql-introspection-and-authz-auditing"
category: "Web"
series: "rootme"
seriesOrder: 8
difficulty: "Intermediate"
tags: ["rootme", "web", "graphql", "api-security"]
officialUrl: "https://www.root-me.org/"
featured: false
comments: true
readingTime: 4
---

Konbanwa, Hoshiyomis — **SuiiKawaii** here! ☄️✨ In this Root-Me Web write-up, we are auditing **GraphQL Introspection, Query Depth & Field Authorization**. Unlike REST APIs where each endpoint maps cleanly to a route handler and middleware stack, GraphQL exposes a typed graph through a single `/graphql` endpoint—which means missing field-level checks or unbounded query trees can quietly expose sensitive objects or exhaust backend resources.

![Suisei Intro](/assets/images/picoctf/suisei-2.gif)

---

## Why Single-Endpoint GraphQL APIs Leak or Overload

In REST architectures, middleware attached to `/api/admin/users` blocks unauthorized callers before business logic runs. In GraphQL, authentication often sits only at the HTTP gateway (`POST /graphql`), while individual type resolvers assume the caller is already authorized to traverse relationships like `organization -> members -> apiTokens` or `note -> author -> privateEmail`.

Three recurring issues show up during GraphQL security reviews:

1. **Unrestricted production introspection:** Leaving `__schema` and `__type` enabled for unauthenticated or low-privilege clients hands reviewers a complete map of internal queries, mutations, deprecated fields, and argument types.
2. **Broken field- and object-level authorization (BOLA/BOPLA):** Root queries check authentication, yet nested resolvers (`User.auditLogs` or `Project.secretKey`) return data without verifying ownership or role context.
3. **Unbounded depth and alias batching:** Cyclic types (`User.friends -> User.friends -> ...`) and GraphQL aliases (`q0: user(id:1)... q99: user(id:100)...`) allow a single HTTP request to fan out into thousands of database queries.

---

## Auditing Schema Exposure via Introspection

During an authorized assessment or Root-Me lab check, the first step is testing whether the endpoint answers standard introspection queries and mapping which queries, mutations, and object fields exist:

```bash
curl -sS -X POST https://lab.local:8443/graphql \
  -H "Content-Type: application/json" \
  -d '{"query":"query { __schema { queryType { name } types { name kind fields { name } } } }"}' | jq '.data.__schema.types[] | select(.name | startswith("__") | not) | {name, fields: [.fields[]?.name]}'
```

Typical output from an unhardened lab endpoint reveals internal fields that were never meant to appear in the frontend bundle:

```json
{
  "name": "Query",
  "fields": ["publicPosts", "userProfile", "internalAuditLookup"]
}
{
  "name": "User",
  "fields": ["id", "username", "role", "passwordResetToken"]
}
```

Even if introspection is disabled, field suggestion errors (`Did you mean "internalAuditLookup"?`) can leak schema names unless disabled in the GraphQL engine configuration.

---

## Query Depth & Alias Amplification Mechanics

Once a schema has self-referential edges or expensive resolvers, you can evaluate resource limits safely in staging using a small depth/alias test query:

```graphql
query DepthAndAliasAudit {
  first: userProfile(id: "101") {
    username
    followers(limit: 10) {
      username
      followers(limit: 10) {
        username
        followers(limit: 10) {
          username
        }
      }
    }
  }
  second: userProfile(id: "102") {
    username
  }
}
```

Without a maximum depth rule, a query complexity budget, and DataLoader batching, a 15-level nested query or 200 aliased fields inside one `POST /graphql` payload can saturate database connection pools while looking like a single `200 OK` request in access logs.

---

## Hardening Resolvers, Depth Budgets & Persisted Queries

Durable GraphQL security requires pushing authorization down into the domain/resolver layer—never relying on hiding field names—and enforcing structural query budgets before execution begins.

```javascript
import depthLimit from "graphql-depth-limit";
import { createComplexityLimitRule } from "graphql-validation-complexity";
import { ApolloServer } from "@apollo/server";
import { GraphQLError } from "graphql";

const resolvers = {
  User: {
    // Field-level authorization inside the resolver itself
    passwordResetToken: (parent, _args, ctx) => {
      if (!ctx.user || (ctx.user.id !== parent.id && ctx.user.role !== "ADMIN")) {
        throw new GraphQLError("Forbidden field access", {
          extensions: { code: "FORBIDDEN" },
        });
      }
      return parent.passwordResetToken;
    },
  },
};

export const server = new ApolloServer({
  typeDefs,
  resolvers,
  introspection: process.env.NODE_ENV !== "production",
  validationRules: [
    depthLimit(5),
    createComplexityLimitRule(1000),
  ],
});
```

For high-assurance APIs where only known first-party web or mobile clients call `/graphql`, **Automatic Persisted Queries (APQ) in allowlist mode** (or compile-time persisted query manifests) goes even further:

```yaml
# Gateway / GraphQL Router persisted-operations policy
persisted_queries:
  enabled: true
  safelist_only: true          # Reject arbitrary ad-hoc query strings in production
  manifest_path: "/etc/graphql/persisted-manifest.json"
limits:
  max_depth: 5
  max_aliases: 15
  max_root_fields: 6
  disable_field_suggestions: true
```

---

## GraphQL Defense Checklist

- **Enforce authz in every resolver/service:** Verify caller identity and object ownership inside domain services or field resolvers, not only at `/graphql` middleware.
- **Turn off production introspection & suggestions:** Set `introspection: false` and strip `"Did you mean ...?"` error hints in production builds.
- **Bound query shape:** Configure maximum depth (`<= 5`), alias caps, pagination limits (`first <= 50`), and complexity scoring, backed by DataLoader batching.
- **Prefer persisted query allowlists:** Serve pre-registered operation hashes in production so arbitrary graph traversal queries are rejected before parsing.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
