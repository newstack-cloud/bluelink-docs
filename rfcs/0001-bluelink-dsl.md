# RFC 0001: A first-class Bluelink DSL

Status: Draft (feasibility)
Author: Andre Sutherland
Working name: Bluelink DSL
Proposed file extension: `.blueprint` (primary), `.bl` (short alias)

## 1. Summary and recommendation

Bluelink blueprints are authored today in two surfaces, YAML and JWCC (JSON With Commas and
Comments). Both embed a real expression sub-language inside `${...}` strings. This RFC asks whether
there is scope for a first-class declarative language that is neither YAML nor JSON, tailored to
Bluelink's label-selector "Link" model.

The recommendation is yes. The case rests on two findings:

1. The embedded expression language is already fighting its host format. Operators are spelled as
   functions (`eq`, `gt`, `and`, `or`, `not`), every expression is wrapped in `${}`, conditions are
   nested `and`/`or`/`not` objects, and cross-namespace references are opaque strings that no YAML or
   JSON tool can resolve, complete, or jump to. A native surface removes all of this friction at once.
2. The Link model (label plus selector, with provider-supplied "glue") has no native equivalent in
   HCL, CUE, Pkl, Dhall, Jsonnet, KCL, or Nickel. Those tools wire resources by explicit reference or
   focus on structuring or generating data. Bluelink's "select targets by label, let the provider
   materialise the connection" is unclaimed territory and deserves first-class syntax.

The language proposed here is selector-native and link-first. Rather than borrowing HCL's generic
block skeleton and bolting linking on as one block, it makes Bluelink's distinctive concepts (typed
declarations, labels, selectors, and linking by selection) the grammar's primary constructs. A
block-and-attribute structure is still used for the parts that describe nested resource config,
because that is the natural shape of that data, but the framing around it is Bluelink's own.

The proposal is deliberately low risk. The language is a front-end only. It lowers to the exact same
`*Blueprint` Go structs that the YAML and JWCC loaders already produce, so the core framework,
providers, link implementations, and validation stay untouched. It ships as an additive third surface
with a converter, so existing blueprints keep working and adoption is opt-in.

The thesis in one line: make linking by selection the verb of the language, keep references symbolic
so the deploy engine still resolves them, and lower everything to the existing canonical schema.

## 2. Motivation

Each pain point below is a direct symptom of authoring an expression language inside a data format that
does not understand it.

- Operators as functions. `${eq(variables.env, "prod")}` and `${and(eq(a, b), gt(c, 2))}` are harder to
  read and write than `env == "prod"` and `a == b && c > 2`. The function spellings exist only because
  YAML and JSON have no operator syntax to borrow.
- The `${}` wrapper. Every dynamic value is a string to the host parser, so the expression is opaque.
  The wrapper is pure ceremony that a native grammar does not need.
- Nested condition objects. A condition today is either a `${...}` string or a tree of `and` / `or` /
  `not` mappings. The tree form is verbose structure standing in for a one-line boolean expression.
- Opaque references. `resources.ordersTable.spec.tableName`, `datasources.network.vpc`, and
  `children.coreInfra.topicId` are strings. Editors cannot resolve them, autocomplete them, validate
  them, or offer go-to-definition without bespoke string parsing.
- Link verbosity. The relationship between a `linkSelector.byLabel` on one resource and the
  `metadata.labels` on another is implicit. Nothing in the syntax signals "this links to that"; the
  reader reconstructs the relationship by eye.

## 3. Design principles

1. Front-end only. The DSL parser produces the canonical `*Blueprint` schema. No new semantics, no
   changes to evaluation, validation, providers, or link resolution.
2. References stay symbolic. The expression layer desugars to the engine's existing `Substitution` AST,
   not to evaluated values. Blueprint references are resolved later by the deploy engine against live
   state, so the DSL must keep them deferred, exactly as YAML and JWCC do.
3. One-to-one with the schema. Every DSL construct maps to a specific schema field. The DSL must not be
   able to express anything the schema cannot represent.
4. Opt-in and additive. YAML and JWCC remain fully supported. The DSL is a third `SpecFormat` plus a
   converter, never a forced migration.
5. Refuse what the engine cannot honour. Where the schema forbids substitutions or supports only a
   restricted shape (most importantly, link selectors), the DSL grammar makes the unsupported form
   un-writable rather than merely discouraged.

## 4. Language tour

The same blueprint, YAML first, then the proposed DSL. The `version` value `2025-11-02` is the only
valid version today.

YAML:

```yaml
version: 2025-11-02

variables:
  environment:
    type: string
    description: Deployment environment
    default: dev
    allowedValues: [dev, staging, prod]

values:
  bucketsToCreate:
    type: array
    value:
      - orders
      - invoices

datasources:
  network:
    type: aws/vpc
    filter:
      field: tags
      operator: has key
      search: Environment
    exports:
      vpc:
        type: string
        aliasFor: vpcId

resources:
  ordersTable:
    type: aws/dynamodb/table
    metadata:
      labels:
        app: orders
    spec:
      tableName: orders-${variables.environment}

  ordersFunction:
    type: aws/lambda/function
    metadata:
      displayName: Orders Function
      labels:
        app: orders
      annotations:
        aws.lambda.function.populateEnvVars: true
    linkSelector:
      byLabel:
        app: orders
      exclude:
        - testOrdersTable
    condition: ${eq(variables.environment, "prod")}
    each: ${values.bucketsToCreate}
    removalPolicy: retain
    spec:
      functionName: orders-handler-${variables.environment}
      environment:
        variables:
          TABLE_NAME: ${resources.ordersTable.spec.tableName}

exports:
  ordersFunctionArn:
    type: string
    field: resources.ordersFunction.spec.functionArn
```

Bluelink DSL:

```
blueprint 2025-11-02

var environment: string = "dev" {
  description = "Deployment environment"
  allowed     = ["dev", "staging", "prod"]
}

value bucketsToCreate: array = ["orders", "invoices"]

data network: aws/vpc {
  where tags has key "Environment"
  export vpc: string from vpcId
}

resource ordersTable: aws/dynamodb/table {
  labels app=orders

  spec {
    tableName = "orders-${environment}"
  }
}

resource ordersFunction: aws/lambda/function {
  displayName = "Orders Function"
  labels app=orders
  links  app=orders except testOrdersTable

  annotations aws.lambda.function {
    populateEnvVars = true
  }

  when     environment == "prod"
  foreach  bucketsToCreate as bucket, n
  onRemove retain

  spec {
    functionName = "orders-handler-${environment}"
    environment {
      variables {
        TABLE_NAME = ordersTable.spec.tableName
      }
    }
  }
}

export ordersFunctionArn: string = ordersFunction.spec.functionArn
```

The shape of the language:

- Preamble. `blueprint 2025-11-02` is a directive. `transform [..]` and a top-level `metadata { }`
  block are optional.
- Typed declarations. `var`, `value`, `resource`, `data`, `include`, and `export` introduce a name with
  a colon type annotation. This reads as "declare a thing of this type," not as a generic config block.
- Builtin scalar types (`string`, `integer`, `float`, `boolean`) are bare keywords; `value` and `export`
  add `array` and `object`. Provider custom types (which contain `/`, for example `aws/region`) are
  written bare after the colon.
- The selector sublanguage. `labels app=orders` and `links app=orders except testOrdersTable` use a
  compact, Kubernetes-style selector literal rather than a map. This is the visual and conceptual core
  of the language.
- Clauses, not nested config, for the dynamic parts. `when` is a guard, `foreach ... as` is iteration,
  `where` is a datasource query, `needs` is dependency, `onRemove` is the removal policy. Each reads as
  a verb or clause.
- `spec { }` is the one genuinely free-form, provider-defined region, so it stays a plain
  block-and-attribute tree.

## 5. The Link model (centerpiece)

The schema supports exactly one linking mechanism: `metadata.labels` (string to string) on a target,
`linkSelector.byLabel` (string to string, all labels must match) on a consumer, `linkSelector.exclude`
(literal resource names), and `metadata.annotations` to configure the connection. There is no link
object in the schema; a link is configuration applied to resources on both sides plus any intermediary
"glue" resources the provider manages.

The implementation confirms the matching is pure equality, AND-ed across labels. In
`libs/blueprint/links/utils.go`, `GroupResourcesBySelector` builds selector keys of the form
`label::key:value` and groups resources by exact string match. There is no OR, no not-equals, and no set
membership anywhere in the engine. Any link syntax the DSL offers must therefore be a strict subset:
label equality joined by AND only.

### Recommended syntax: linking as a verb over a selector literal

On the consuming resource, a `links` clause whose argument is a selector literal:

```
resource orderApi: aws/serverless/api {
  links app=orderApi, tier=api except testOrdersTable
}
```

On the target resource, labels mark it as selectable. Any configuration a link needs is carried in
`annotations`, but annotations are general resource metadata, not a link construct (see the note below),
so the same block sets any annotation:

```
resource createOrderFunction: aws/serverless/function {
  labels app=orderApi, tier=api

  annotations aws.serverless.lambda.http {
    enabled = true       # lowers to "aws.serverless.lambda.http" = true
    path    = "/orders"  # lowers to "aws.serverless.lambda.http.path" = "/orders"
    method  = "post"     # lowers to "aws.serverless.lambda.http.method" = "post"
  }
}
```

The selector sublanguage:

```
selector     = label match , { "," , label match } ;
label match  = name , "=" , ( name | string literal ) ;
links clause = "links" , selector , [ "except" , exclude list ] ;
labels clause= "labels" , selector ;
exclude list = name | "[" , name , { "," , name } , "]" ;
```

Why this is the right shape:

- The selector literal is honest about the engine, by construction. A selector is a comma-separated list
  of `key=value` equalities. The grammar has no boolean operators at all, so `||`, `!=`, and comparisons
  are simply not expressible. This is a stronger guarantee than an HCL-style boolean predicate like
  `label.app == "orders" && ...`, which looks like a general expression and tempts authors toward
  selectors the engine cannot evaluate. `links app=orderApi, tier=api` lowers directly to:

  ```yaml
  linkSelector:
    byLabel: { app: orderApi, tier: api }
  ```

- `except` takes bare resource-name identifiers, not strings and not expressions. Bare identifiers parse
  as name references the tool can validate against declared resources, and they make "no substitutions
  allowed in exclude" a syntactic guarantee rather than a validation-time check.
- Directionality reads naturally. `links` lives on the resource that consumes others, which matches the
  engine's framing where the consumer carries the `linkSelector`, and the Kubernetes service/selector
  mental model the docs already use. The clause reads as a sentence: this resource links to things
  labelled like so.
Annotations are general resource metadata, not link configuration. This is worth stating plainly because
it is easy to conflate the two. The `annotations` block sets any key that the resource provider,
transformers, or, where relevant, a link implementation may read. Some keys configure a link, like the
HTTP routing above; many do not, for example `aws.cloudformation.roleArn`, which configures deployment
and has nothing to do with links. The DSL does not distinguish them syntactically, matching the schema,
where they are one `metadata.annotations` map. Annotation values are full expressions (the schema allows
substitutions in annotations). The namespace form `annotations <prefix> { ... }` is only dotted-key
grouping for readability and carries no link-specific meaning; a flat `annotations { "a.b.c" = v }` block
is equivalent.

### Rejected alternatives

- Top-level directional arrow, for example `orderApi -> [app=orderApi] { ... }`. It reads well but does
  not lower cleanly. The schema has no link object, so a top-level link must be decomposed and scattered
  back onto resources: the selector onto the consumer's `linkSelector` and any per-target annotations
  onto each matched target's `metadata.annotations`. Since annotations are per-target and a selector can
  match many resources, a top-level form cannot express them without a per-target clause, at which point
  it collapses back into the recommended form. It is also impossible to reconstruct from YAML reliably,
  so it would be write-only sugar with no clean round-trip. It can be revisited later strictly as sugar
  that lowers to the `links` clause, never the reverse.
- Boolean predicate selectors, for example allowing `&&`, `||`, or `!=` in the selector. This would let
  authors write selectors the engine cannot evaluate (see `links/utils.go`). Rejected on the "refuse
  what the engine cannot honour" principle. The selector literal avoids this by not having boolean
  operators in its grammar at all.

## 6. Native expressions and references

Drop `${}` outside strings. Keep `${expr}` only inside string literals, where `expr` is the full native
expression language. This keeps the in-string interpolation syntax authors already know while removing
the bare wrapper everywhere else.

```
spec {
  url  = "https://${network.vpcEndpoint}:3000/api"   # interpolation keeps ${...}
  name = "${bucket}-${environment}"
}

when environment == "prod"                            # bare expression, no ${}
```

References are bare and resolved by name. Top-level declarations (`var`, `value`, `resource`, `data`,
`include`) introduce names into a single namespace, so the parser resolves a bare identifier to the
right kind by looking up its declaration. This is a property a real language can have and YAML cannot.

| Reference in DSL | Resolves to (by declaration) | Lowers to |
| --- | --- | --- |
| `environment` | a `var` | `variables.environment` |
| `bucketsToCreate` | a `value` | `values.bucketsToCreate` |
| `ordersTable.spec.arn` | a `resource` | `resources.ordersTable.spec.arn` |
| `network.vpc` | a `data` | `datasources.network.vpc` |
| `coreInfra.topicId` | an `include` | `children.coreInfra.topicId` |
| `bucket` / `n` | a `foreach ... as bucket, n` binding | `elem` / `i` |

Accessors (`.prop`, `[0]`, `[]` for first, `["quoted.name"]`) are unchanged from the existing
substitution grammar. To keep bare references unambiguous, declared names must be globally unique across
kinds, and loop bindings shadow within their resource. An optional explicit qualifier (`var.x`,
`value.x`, `resource.x`, `data.x`, `child.x`) is allowed as an escape hatch and for disambiguation.

Operators replace operator-functions. These are pure surface sugar; the compiler desugars them straight
back into the existing functions, so the evaluator is untouched.

| Function form (schema) | DSL operator | Desugars to |
| --- | --- | --- |
| `eq(a, b)` | `a == b` | `eq(a, b)` |
| `not(eq(a, b))` | `a != b` | `not(eq(a, b))` |
| `gt(a, b)` | `a > b` | `gt(a, b)` |
| `ge(a, b)` | `a >= b` | `ge(a, b)` |
| `lt(a, b)` | `a < b` | `lt(a, b)` |
| `le(a, b)` | `a <= b` | `le(a, b)` |
| `and(a, b)` | `a && b` | `and(a, b)` |
| `or(a, b)` | `a \|\| b` | `or(a, b)` |
| `not(a)` | `!a` | `not(a)` |

The existing engine has no infix operators at all (`libs/blueprint/substitutions/core_functions.go`
defines `eq`, `gt`, `ge`, `lt`, `le`, `and`, `or`, `not` as function names), so this mapping is exactly
one-to-one with no ambiguity.

Function calls keep their names, arity, and named-argument support. The `_g` composable variants stay
explicit, because the engine treats `trimprefix` and `trimprefix_g` as different functions (one applies
now, one returns a partially applied function for use inside `map`/`filter`). A native pipe `|>` is
offered as sugar over `pipe`/`compose` for left-to-right data flow:

```
names |> filter(has_prefix_g("svc-")) |> map(to_upper_g) |> sort()
```

desugars to the existing nested calls:

```
sort(map(filter(names, has_prefix_g("svc-")), to_upper_g))
```

`x |> f(a, b)` inserts the subject as the first argument, giving `f(x, a, b)`; `x |> f` gives `f(x)`.

The `none` literal is a bare keyword in expressions, with the same context-dependent behaviour the spec
defines (omit a field, become empty string in interpolation, be filtered from arrays, be dropped from
maps, and propagate through most functions). Lowering is identity.

Operator precedence, lowest to highest binding: `||`; `&&`; `==` and `!=`; `<` `<=` `>` `>=`; `|>`; unary
`!` and unary `-`; then call, member access, and index. Parentheses group. Precedence is a parser concern
only; after desugaring everything is explicit nested function calls.

The nested condition object collapses into a single boolean expression in the `when` clause:

```yaml
# YAML
condition:
  and:
    - ${eq(variables.environment, "prod")}
    - or:
        - ${gt(values.replicas, 2)}
        - ${not(variables.featureFlag)}
```

```
# DSL
when environment == "prod" && (replicas > 2 || !featureFlag)
```

The `Condition` schema type accepts either a `StringValue` substitution or the nested `And`/`Or`/`Not`
tree. The DSL lowers `when` to the single `StringValue` form (a mechanical desugar of the expression
AST). The converter folds both schema forms back into one expression.

## 7. Iteration

`foreach` carries the iteration source and binds the element and, optionally, the index:

```
resource bucket: aws/s3/bucket {
  foreach bucketsToCreate as item, idx

  spec {
    bucketName = "${item}-${environment}"
    tag        = "index-${idx}"
  }
}
```

Lowering: `foreach <expr> as <item>[, <idx>]` becomes `each: ${<expr>}`; the element binding `<item>`
becomes `elem` (accessors preserved, so `item.name` becomes `elem.name`); the index binding `<idx>`
becomes `i`.

The schema constraint that `each` cannot reference other resources or child blueprints is enforced
statically: the DSL validates the `foreach` reference set and rejects any `resource`, `data` derived from
a resource, or `child` reference, pointing at the offending reference. Only `var`, `value`, literals, and
pure functions over those are permitted. This turns a deploy-time validation failure into a parse-time
error.

## 8. Lowering and the one-to-one guarantee

Every DSL construct maps to a specific schema field under `libs/blueprint/schema`.

| DSL construct | Schema field | Type | Notes |
| --- | --- | --- | --- |
| `blueprint <version>` | `Blueprint.Version` | `*ScalarValue` | static literal |
| `transform [..]` | `Blueprint.Transform` | `*TransformValueWrapper` | static strings only |
| top-level `metadata { }` | `Blueprint.Metadata` | `*MappingNode` | expressions allowed |
| `var x: t = d { ... }` | `Blueprint.Variables[x]` | `*Variable` | `allowed` and default are scalar literals |
| `value x: t = e { ... }` | `Blueprint.Values[x]` | `*Value` | `value` is a MappingNode, expressions allowed |
| `data x: t { ... }` | `Blueprint.DataSources[x]` | `*DataSource` | type from the declaration |
| `where <f> <op> <s> [and ..]` | `DataSource.Filter` | `*DataSourceFilters` | one clause to object, many to array |
| `export n: t [from src]` / `export *` | `DataSource.Exports` | `*DataSourceFieldExportMap` | `from` is `aliasFor` |
| `resource x: t { ... }` | `Blueprint.Resources[x]` | `*Resource` | type from the declaration |
| `displayName = ..` | `Metadata.DisplayName` | `*StringOrSubstitutions` | expressions allowed |
| `labels k=v, ..` | `Metadata.Labels` | `*StringMap` | static strings, no expressions |
| `annotations { k=v }` or `annotations ns { }` | `Metadata.Annotations` | `*StringOrSubstitutionsMap` | general metadata, dotted keys, expressions allowed |
| `custom { }` | `Metadata.Custom` | `*MappingNode` | free-form metadata, any type |
| `links <selector>` | `LinkSelector.ByLabel` | `*StringMap` | selector literal to label map |
| `links .. except <names>` | `LinkSelector.Exclude` | `*StringList` | literal resource names |
| `when <expr>` | `Condition.StringValue` | `*StringOrSubstitutions` | single `${...}` |
| `foreach <expr> as ..` | `Resource.Each` | `*StringOrSubstitutions` | single `${...}` |
| `needs [names]` | `Resource.DependsOn` | `*DependsOnList` | literal names |
| `onRemove retain` | `Resource.RemovalPolicy` | `*RemovalPolicyWrapper` | keyword `delete` or `retain` |
| `spec { }` | `Resource.Spec` | `*MappingNode` | expressions allowed anywhere |
| `export x: t = <path>` | `Blueprint.Exports[x]` | `*Export` | `field` is a literal path, see below |
| `include x { ... }` | `Blueprint.Include[x]` | `*Include` | `path`, `with` to variables, `metadata` |

The "make it un-writable" rule. Wherever the schema (by type or by the validation layer) forbids
substitutions, the DSL should reject earlier and, where possible, syntactically.

| Site | Schema rule | DSL enforcement |
| --- | --- | --- |
| `resource`/`data` type | static literal | declaration header position, cannot be an expression |
| `onRemove` | static `delete`/`retain` | bare keyword only |
| `links .. except`, `needs` | literal names, no subs | bare identifiers only, resolved against declarations |
| `transform` | static strings, no subs | string literals only |
| `labels` values, selector values | static strings | selector sublanguage, no interpolation or references |
| selector shape | label equality, AND only | selector grammar has no boolean operators |

Two parsed-but-not-evaluated sublanguages need special handling:

- `export.field`. The point of the DSL is to make `${resources.x.spec.y}` read as `ordersTable.spec.y`,
  yet in an export the path must be a literal path string, not an evaluated reference (the schema stores
  it as a `ScalarValue` and resolves it specially; substitutions are disallowed). The DSL parses the
  right side of `export x: t = ..` as a reference path only (no functions, operators, interpolation, or
  literals other than the path), then serializes it back to the canonical string
  `resources.ordersTable.spec.y` and emits a plain string. A bare-name path is normalized to the
  canonical `resources.` form so the stored path is unambiguous.
- The selector literal, covered in section 5: parsed with the selector grammar, lowered to the `byLabel`
  map, never evaluated as a boolean.

## 9. Converter and round-trip

The DSL ships with conversion so existing blueprints can move both ways.

What the engine already provides. The substitution AST in `libs/blueprint/substitutions/types.go` is the
shared currency. A bidirectional serializer already exists in `libs/blueprint/substitutions/output.go`
(`SubstitutionsToString` / `SubstitutionToString`), which turns the AST back into `${...}` strings and is
exercised by the existing YAML and JSON marshallers. The DSL adds two new pieces: a native expression
parser (native syntax to AST) and a native printer (AST to native syntax). The existing parser and
`output.go` handle the canonical `${...}` form on the YAML and JWCC side.

Direction by direction:

- DSL to YAML/JWCC. Lower the DSL to `*Blueprint` (expressions become substitution AST), then the
  existing YAML and JSON marshallers emit `${...}` via `output.go`. The serializer is reused as is.
- YAML/JWCC to DSL. Parse to `*Blueprint` with the existing loaders, then walk the schema and the
  substitution AST with the new native printer to emit selector literals, clauses, native operators, and
  bare references.

Clean vs lossy:

- Lossless in meaning: overall structure, the `${}` removal, the operator and pipe sugar (a bijection
  with the functions), the selector literal (a faithful rendering of the `byLabel` map), and the `none`
  literal.
- Lossy by representation, not meaning: comments and key ordering do not exist in the canonical schema,
  so a round-trip through `*Blueprint` drops them. Condition shape is normalized (the nested object form
  comes back as a collapsed expression). Bare references are emitted unqualified where unambiguous and
  qualified on collision. Loop bindings are emitted with canonical names (`elem`, `i`) since the schema
  stores `each` positionally, not the author's chosen binding names. These should be documented so users
  are not surprised.

Two converter modes:

1. Schema-level (object to object). Meaning-faithful, normalizes ordering, comments, condition shape,
   reference spelling, and loop binding names. Suitable for programmatic use and exports.
2. Source-level (text to text). A best-effort one-time migration tool that preserves comments and
   ordering by working on the source text rather than the lowered object. This is the only way to keep
   comments, because the canonical schema is intentionally comment-free.

YAML anchors, aliases, and tags are unsupported by the spec already, so there is nothing to round-trip
there; native references replace any need for them.

## 10. Tooling impact

A Blueprint Language Server already ships behind the Bluelink VSCode extension, so the home for DSL
tooling exists and the appetite is demonstrated. Adding the DSL means a grammar, a formatter, and a
parser front-end in that server, alongside the existing YAML and JWCC support.

The DSL parser must populate `SourceMeta` and `FieldsSourceMeta` on the schema structs (every schema type
carries them). These drive diagnostics, hovers, and go-to-definition. Because references become real,
name-resolved identifiers in the DSL, the language server can offer resolution, completion, and
jump-to-definition for every reference, and can power selector-aware features (for example, listing the
resources a `links` clause currently matches), which is not feasible while references and selectors are
opaque strings inside YAML.

## 11. Costs, risks, and alternatives

Costs and risks:

- Loss of universal tooling. YAML and JSON have editors, linters, and libraries everywhere. The DSL must
  bring its own grammar, formatter, highlighting, and error messages.
- Converter maintenance. Two surfaces plus a converter is more to keep correct as the schema evolves.
- Schema-drift tax. The DSL must track the canonical schema one-to-one. Every new schema field needs a
  DSL mapping or the surfaces diverge.
- Teaching cost. A third surface is another thing to document and explain, even if it is opt-in. The
  selector-native style is more distinct from existing IaC tools, which is the point, but it does raise
  the initial learning curve compared to an HCL look-alike.

Prior art, and why none fits the Link model:

- HCL wires resources by explicit reference (`table.arn`). Familiar and mature, but no label-selector
  linking, and its generic block skeleton hides Bluelink's model rather than expressing it.
- CUE, Pkl, Dhall, Jsonnet, KCL, Nickel are about structuring, validating, or generating data, with
  typing and imports. They evaluate eagerly to static values, which is at odds with blueprints' deferred
  references (resolved by the deploy engine against live state), and none expresses "select targets by
  label and let a provider materialise the connection." They can sit above the format as generators, but
  cannot be the format without turning the reference and link layers back into opaque strings.

The Link model and the deferred reference layer together are precisely the gap that justifies a greenfield
surface rather than adopting one of these.

## 12. Phased path (feasibility framing, not a commitment)

1. Expression parser that desugars native operators, bare references, pipe, and `none` to the existing
   substitution AST, validated against `output.go` round-tripping.
2. Resource and link constructs lowering to `*Blueprint`, including the selector literal, the
   `annotations` block, `foreach ... as`, `when`, and the "make it un-writable" enforcement for
   no-substitution sites.
3. Remaining declarations (`var`, `value`, `data` with `where`/`export`, `include`, `export`, the
   `blueprint` preamble) and a third `SpecFormat` loader.
4. Converter (both modes) and language server integration (grammar, formatter, diagnostics, go-to-def,
   selector match preview).

## 13. Open questions

- File extension: `.blueprint` vs `.bl` vs something else.
- Bare references with global name resolution vs always-qualified references (`var.x`, `data.x`). Bare is
  terser and more distinct; qualified is more explicit at the point of use. The proposal is bare by
  default with optional qualifiers.
- Loop binding names (`foreach .. as item, idx`) vs reusing the engine keywords (`elem`, `i`) directly.
- Whether to ship the top-level arrow later as optional sugar that lowers to the `links` clause.
- Flat `annotations { }` vs the optional namespace-grouping form `annotations ns { }`: ship both, or
  only one, in the first cut. Neither is link-specific.
- Canonical formatter rules (selector alignment, clause ordering, block thresholds).

## Appendix: implementation anchors

All paths are under `~/projects2025/bluelink/libs/blueprint`.

- Canonical schema: `schema/schema.go`, `schema/resource.go`, `schema/condition.go`, `schema/variable.go`,
  `schema/values.go`, `schema/datasource.go`, `schema/include.go`, `schema/export.go`.
- Format plug-in point: `schema/load.go` (`Load`, `LoadString`, `SpecFormat` with `yaml` and `jwcc`).
- Expression AST and reuse: `substitutions/types.go`, `substitutions/core_functions.go` (operators are
  functions), `substitutions/output.go` (bidirectional serializer).
- Deferred resolution (why references must stay symbolic): `subengine/resolve_substitutions.go`
  (`link()` returns `errMustResolveOnDeploy` during change staging; property references resolve against
  deployed state).
- Link matching truth: `links/utils.go` (`GroupResourcesBySelector`, equality-only AND on `label::k:v`
  keys), `validation/resource_validation.go` (rejects substitutions in `linkSelector.exclude`).
