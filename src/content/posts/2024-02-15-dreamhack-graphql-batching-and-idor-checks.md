---
title: "Dreamhack — GraphQL API: Preventing Batching Abuse & Object IDOR"
description: "Enforcing object ownership checks inside every GraphQL resolver — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2024-04-01"
slug: "dreamhack-graphql-batching-and-idor-checks"
category: "Web"
series: "dreamhack"
seriesOrder: 6
difficulty: "Intermediate"
tags: ["dreamhack", "web", "graphql", "idor"]
officialUrl: "https://dreamhack.io/"
featured: false
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ Today we are looking at **GraphQL API security** in the style of Dreamhack's modern web challenges: why single-endpoint GraphQL architectures bypass classic HTTP rate limits via batching/aliasing, and how resolver-level Broken Object Level Authorization (IDOR) exposes private records when authentication is checked only at the gateway.

![Suisei Intro](/assets/images/picoctf/suisei-8.gif)

---

## Why REST Gateways Miss GraphQL Abuse

In a traditional REST API, distinct URLs (`/api/v1/notes/42`, `/api/v1/auth/otp`) make per-route rate limiting and authorization middleware straightforward. In GraphQL, every query and mutation enters through a single `POST /graphql` endpoint, shifting routing, field selection, and multiplicity into the GraphQL execution engine itself.

This creates two high-impact failure modes:

1. **Batching & Alias Amplification:** HTTP-level rate limiters count one `POST /graphql` request as a single hit, even if the JSON body holds an array of 100 operations or a single document containing 200 aliased fields:
   ```graphql
   query AliasAmplification {
     a0: verifyPin(pin: "0000") { ok }
     a1: verifyPin(pin: "0001") { ok }
     a2: verifyPin(pin: "0002") { ok }
     # ...repeated hundreds of times in one HTTP request
   }
   ```
2. **Resolver-Level IDOR (BOLA):** An authentication decorator verifies that the caller holds a valid JWT, yet the `note(id: ID!)` resolver fetches the database row solely by `id` without verifying that the authenticated user owns that object.

---

## Transport & AST Validation: Stopping Batching and Cycles

Defense against GraphQL resource/rate-limit abuse happens at two points before resolvers ever execute:

1. **Reject JSON array batching** at the HTTP/ASGI transport layer unless a first-party client explicitly requires persisted batched queries.
2. **Enforce AST validation rules** (`graphql.validation.ValidationRule`) to cap query depth, alias count, and overall field complexity.

```json
[
  { "query": "mutation { verifyPin(pin: \"1001\") { ok } }" },
  { "query": "mutation { verifyPin(pin: \"1002\") { ok } }" }
]
```

Below is a clean Python implementation using `graphql-core` / Strawberry validation rules to cap both aliases and nesting depth, paired with an ownership-enforced resolver:

```python
from graphql import ASTValidationRule, FieldNode, GraphQLError
from graphql.language import SelectionSetNode


class AliasAndDepthLimitRule(ASTValidationRule):
    MAX_ALIASES = 10
    MAX_DEPTH = 5

    def __init__(self, validation_context):
        super().__init__(validation_context)
        self.alias_count = 0

    def enter_field(self, node: FieldNode, *_):
        if node.alias is not None:
            self.alias_count += 1
            if self.alias_count > self.MAX_ALIASES:
                self.report_error(
                    GraphQLError(
                        f"Alias limit exceeded (max {self.MAX_ALIASES})",
                        nodes=[node],
                    )
                )

    def enter_selection_set(self, node: SelectionSetNode, *_):
        # Count ancestor SelectionSetNodes to enforce maximum query depth
        depth = sum(1 for anc in self.context._ast_ancestors if isinstance(anc, SelectionSetNode))
        if depth > self.MAX_DEPTH:
            self.report_error(
                GraphQLError(
                    f"Query depth exceeded (max {self.MAX_DEPTH})",
                    nodes=[node],
                )
            )
```

### Enforcing Ownership Inside Every Resolver

Never enforce authorization solely on the top-level `Query` field—GraphQL lets clients reach the same object type through nested relations (e.g., `user { privateNotes { secret } }`). Always require the caller context inside the resolver or data-loader layer itself:

```python
def resolve_note(root, info, id: str):
    current_user = info.context.get("user")
    if current_user is None:
        raise GraphQLError("Authentication required")

    note = info.context["repo"].get_note_by_id(id)
    # Uniform response prevents leaking whether an unauthorized ID exists
    if note is None or note.owner_id != current_user.id:
        raise GraphQLError("Note not found")

    return note
```

Notice two subtle details here:
- Returning `"Note not found"` for both missing records and unauthorized records prevents ID enumeration.
- Pushing the ownership check into `repo.get_note_for_user(id, current_user.id)` is even stronger, because no nested resolver can accidentally invoke an unguarded lookup helper.

---

## Verifying Protections Locally

Verify transport batching rejection, AST alias limits, and IDOR isolation against your local GraphQL server with `curl`:

```bash
# 1. Confirm JSON array batching is rejected at the HTTP layer
curl -s -X POST http://127.0.0.1:8000/graphql \
  -H "Content-Type: application/json" \
  -d '[{"query":"{ health }"},{"query":"{ health }"}]'
# {"error":"Batched GraphQL requests are disabled"}

# 2. Confirm >10 aliases fail validation before resolver execution
curl -s -X POST http://127.0.0.1:8000/graphql \
  -H "Content-Type: application/json" \
  -d '{"query":"{ a1:health a2:health a3:health a4:health a5:health a6:health a7:health a8:health a9:health a10:health a11:health }"}'
# {"errors":[{"message":"Alias limit exceeded (max 10)"}]}

# 3. Confirm another user's note ID returns the uniform not-found error
curl -s -X POST http://127.0.0.1:8000/graphql \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $USER_B_TOKEN" \
  -d '{"query":"{ note(id: \"1\") { title content } }"}'
# {"data":{"note":null},"errors":[{"message":"Note not found"}]}
```

---

## GraphQL Hardening Checklist

- **Disable introspection in production** (`NoSchemaIntrospectionCustomRule`) if the API is private.
- **Disable array batching & cap aliases:** Bound both `MAX_ALIASES` and query cost/depth so one HTTP request cannot multiply sensitive mutations.
- **Authorize at the object/repository boundary:** Every resolver returning user-owned nodes must filter by `info.context["user"].id` and return uniform errors on denial.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/suihi.gif)
