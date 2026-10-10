# Operation Aegis: The Pipelined ZKP Processor

**Version:** 1.0 draft\
**Format:** Browser-based drag-and-drop circuit-design challenge\
**Target:** Approximately 50 student submissions

> **Publication note:** Sections 1--9 are student-facing. Sections
> 10--16 are an organizer-only implementation contract and should not be
> published before the event unless you want the evaluation details
> public.

# Part I --- Student-facing challenge

## 1. Scenario

You are designing the cryptographic core of the Aegis Gateway. For each
incoming identity request, your circuit must produce a commitment,
challenge, and response for a Schnorr-style non-interactive proof.

The chip has a limited gate budget and must process a continuous stream
without mixing values from different requests. A supply-chain adversary
can observe every wire classified as **observable** by the fixed threat
model, across clock cycles and requests.

A submission must pass all three requirements:

1.  **Functional correctness:** outputs match the equations below.
2.  **Security-policy compliance:** protected values remain inside the
    protected region, and fresh independent randomness is used as
    required.
3.  **Efficiency:** minimize the official score denominator while
    remaining correct and secure.

A submission failing functional verification or the security audit
receives **score 0**.

## 2. Cryptographic context

The system uses a cyclic subgroup of prime order `q` with public
generator `G`. Let `S` be the master secret and `Y = G^S` its public
key. `ID` is a public request identifier. Scalar arithmetic is modulo
`q`; group exponentiation uses the selected group's arithmetic. If a
multiplicative finite-field group is used, its ambient modulus is
denoted `p`, not `q`.

For each request `i`, the circuit must compute:

\[ C_i=G\^{r_i} \]

\[ e_i=H(`\operatorname{encode}`{=tex}(C_i,ID_i))`\bmod`{=tex}q \]

\[ z_i=r_i+e_iS`\pmod`{=tex}q \]

`r_i` is a fresh, independently sampled nonce. The evaluator fixes an
unambiguous, length-delimited encoding and hash-to-scalar rule. The
circuit outputs `(C_i, e_i, z_i)`.

The public verifier checks:

\[ `\boxed{G^{z_i}\stackrel{?}{=}C_iY^{e_i}}`{=tex} \]

because `z_i = r_i + e_i S (mod q)` implies
`G^z_i = G^r_i (G^S)^e_i = C_i Y^e_i`.

The simulator's cryptographic primitives are educational abstractions,
not a production cryptographic implementation.

## 3. Masking requirement

The vault accepts a mask `m_i` and outputs:

\[ V_i=S+m_i`\pmod`{=tex}q. \]

The response may be computed using this identity:

\[

```{=tex}
\begin{aligned}
z_i&=(r_i+e_iV_i)-e_im_i\pmod q\\
&=r_i+e_i(S+m_i)-e_im_i\pmod q\\
&=r_i+e_iS\pmod q.
\end{aligned}
```
\]

This identity is correct, but it does not make every intermediate safe
to expose.

Each request must use a fresh nonce `r_i` and fresh mask `m_i`,
independently sampled from `S`, each other, and random values used by
other requests. The contest's TRNG abstraction returns an independent
uniform scalar in `Z_q`; its cost includes scalar sampling.

Mask reuse violates the contest policy. The evaluator must not claim
that reuse mathematically reveals `S` unless it can exhibit a valid
derivation from observable values.

## 4. Threat model: controlled leakage (Option A)

### Attacker can observe

-   Public parameters `G,q` (and `p` if applicable), `ID_i`, public key
    `Y`.
-   Required outputs `C_i,e_i,z_i`.
-   Masked vault output `V_i = S + m_i (mod q)`.
-   Every other wire classified observable by the fixed evaluator
    policy, across time and requests.

The attacker can perform algebraic reasoning, but is assumed not to
break the selected group's discrete-logarithm problem or the hash
function.

### Attacker cannot observe

-   Master secret `S`, nonce `r_i`, or mask `m_i`.
-   `e_i m_i`.
-   `t_i = r_i + e_i V_i (mod q)`.
-   Any internal wire carrying one of these protected values or a copy
    of it.
-   Internal wires inside the explicitly designated protected
    response-computation region.

`V_i` may be observable because a fresh uniform `m_i` makes it uniformly
distributed independently of `S` for a single request. The policy
requires masks to be independent across requests as a conservative
implementation rule.

### Protected region

The vault and response arithmetic handling protected values form a
trusted protected region. Only the designated public ports may cross its
boundary. The editor must render this boundary; contestants cannot mark
arbitrary wires as protected. The server derives the classification from
fixed component/port rules.

The signals `r_i`, `m_i`, `e_i m_i`, and `t_i` must never cross into
observable outputs or taps. A delay, rename, or extra component does not
make a value secret.

This is a deliberately controlled contest model, not a claim that
ordinary wires or delay registers are physically tamper-proof.

## 5. Hardware sandbox

  -------------------------------------------------------------------------
  Component         Function                     Latency          Gate cost
  ----------------- ----------------- ------------------ ------------------
  `VAULT(m)`        Stores `S`;                  1 cycle              100 G
                    outputs                              
                    `S + m (mod q)`                      

  `TRNG()`          Fresh independent           5 cycles              250 G
                    uniform scalar in                    
                    `Z_q`                                

  `HASH_256(x,y)`   Challenge hash              3 cycles              150 G
                    over encoded `C`                     
                    and `ID`, mapped                     
                    to `Z_q` by                          
                    evaluator rule                       

  `MOD_EXP(x)`      Computes `G^x` in          10 cycles              400 G
                    the selected                         
                    group                                

  `MOD_MUL(x,y)`    Scalar product              2 cycles              100 G
                    modulo `q`                           

  `MOD_ADD(x,y)`    Scalar sum modulo            1 cycle               20 G
                    `q`                                  

  `MOD_SUB(x,y)`    Scalar difference            1 cycle               20 G
                    modulo `q`                           

  `DELAY(x,d)`      FIFO delay by             `d` cycles             `5d` G
                    exactly `d`                          
                    cycles                               
  -------------------------------------------------------------------------

### Timing semantics

-   A primitive with latency `L` is non-pipelined and accepts a new
    operation only after its previous operation completes; its
    initiation interval is `L`.
-   Different copies of a primitive can operate in parallel. Every copy
    incurs its full gate cost.
-   `DELAY(x,d)` preserves value and request identity and delays it by
    exactly `d` cycles.
-   The simulator carries request tags/valid bits without separately
    chargeable gates.
-   The circuit may not mix values belonging to different request IDs.
-   **Latency** is time from request acceptance to its output triple.
-   **Initiation interval (II)** is the minimum sustained cycle gap
    between consecutive correct output triples after the pipeline fills.
-   The evaluator must account for component busy periods. A 10-cycle
    `MOD_EXP` cannot accept a new operation every cycle.

## 6. Required task

Build a continuous circuit that:

1.  Accepts a stream of IDs.
2.  Generates fresh independent `r_i` and `m_i` per request.
3.  Computes `C_i = G^{r_i}`.
4.  Computes `e_i = H(encode(C_i, ID_i)) mod q`.
5.  Computes `V_i = S + m_i mod q`.
6.  Computes `z_i = (r_i + e_i V_i) - e_i m_i mod q`.
7.  Outputs the matching `(C_i,e_i,z_i)` for each request.
8.  Aligns inputs with delay buffers where necessary.
9.  Passes the fixed controlled-leakage audit.
10. Minimizes the official score denominator.

Use only listed primitives. Do not hardcode outputs or secrets, bypass
the vault, use fixed randomness, mix requests, expose protected signals,
or exploit differences between preview and evaluator. Incorrect or
insecure designs score zero.

## 7. Scoring

For submissions passing functional verification and security audit:

\[ `\boxed{\text{Score}=\frac{10,000}{A\cdot II}}`{=tex} \]

`A` is the sum of gate costs of every placed component, including
duplicates and delay buffers. `II` is the measured steady-state
initiation interval. Higher is better.

Latency is reported separately and is not substituted for `II`. A
circuit may have a long first-output latency but still produce one
output every cycle after the pipeline fills.

The leaderboard must show functional status, security status, area,
latency, II, score, and concise failure explanations. The
server-computed score is authoritative.

## 8. Submission workflow

1.  Open the browser circuit editor.
2.  Drag components onto the canvas and connect typed ports.
3.  Add delays to align signals.
4.  Run local preview.
5.  Submit the circuit graph for server-side verification.
6.  Review functional, security, timing, and area results.
7.  Revise and resubmit before the deadline.

Submissions are serialized circuit graphs, not screenshots. The server
independently validates every graph and does not trust client-reported
scores.

## 9. Common traps

### Trap 1 --- Pipeline desynchronization

If `ID_i` reaches the hash before the corresponding `C_i`, the hash
receives values from different request cycles. Use delays to align
request IDs.

### Trap 2 --- Mask freshness

Each request needs an independent fresh mask. Reuse violates the policy.
The audit should identify the random-source dependency; it must not
claim mathematical recovery of `S` without a derivation from observable
values.

### Trap 3 --- Exposed intermediates

Let `t_i = r_i + e_i V_i`. If the attacker sees both `t_i` and public
`z_i`, then `e_i m_i = t_i - z_i (mod q)`. If `e_i` is invertible modulo
`q`, this reveals `m_i`, and `V_i - m_i` reveals `S`. Therefore `t_i`
and `e_i m_i` must stay protected. Reordering operations or adding
delays does not hide a value.

------------------------------------------------------------------------

# Part II --- Website and evaluator implementation contract

> **Organizer-only until intentionally published.**

## 10. Browser editor requirements

The site must provide a drag-and-drop palette, canvas, typed ports,
connect/reconnect/delete/move interactions, a visible protected-region
boundary, request-ID timing visualization, local preview, save/load,
JSON import/export, server-side submission, and a report separating
functional, security, timing, and area results.

The client may provide quick feedback, but all authoritative checks must
be repeated on the server.

## 11. Circuit graph format

A submission is a versioned directed graph. Example shape:

``` json
{
  "schemaVersion": 1,
  "nodes": [
    {"id": "mul_1", "type": "MOD_MUL", "position": {"x": 320, "y": 180}, "config": {}}
  ],
  "edges": [
    {"from": {"node": "vault_1", "port": "out"}, "to": {"node": "mul_1", "port": "a"}}
  ],
  "outputs": {
    "C": {"node": "exp_1", "port": "out"},
    "e": {"node": "hash_1", "port": "out"},
    "z": {"node": "sub_1", "port": "out"}
  }
}
```

This is illustrative; the production schema must define every port,
type, configuration, and fan-out rule.

Reject unknown component types or schema versions, missing ports,
type-incompatible edges, invalid configurations, illegal combinational
cycles, nonexistent references, disallowed components, unrecognized
behavior-changing fields, and graphs exceeding published
node/delay/resource limits.

The server computes area, latency, II, audit status, and score itself.

## 12. Functional verification

For hidden test batches, the evaluator must:

1.  Generate a hidden `S`, consistent `Y=G^S`, public parameters, and a
    stream of IDs.
2.  Supply independent test randomness to TRNG instances.
3.  Simulate the graph cycle-by-cycle, retaining request identity.
4.  Check every output corresponds to the correct request.
5.  Check `C_i=G^{r_i}`,
    `e_i=H(encode(protocol_label,G,Y,C_i,ID_i)) mod q`, and
    `z_i=r_i+e_i S mod q`.
6.  Check `G^{z_i}=C_i Y^{e_i}`.
7.  Test back-to-back traffic, pipeline fill/drain, and multiple
    requests.
8.  Reject stale, missing, duplicate, or cross-request outputs.

Use randomized vectors and defined edge cases. Keep secrets and random
values hidden. The simulator and verifier must use identical encoding
and hash-to-scalar rules.

## 13. Security audit

The audit must derive signal classifications from fixed rules, not
contestant-supplied UI labels.

Minimum checks:

-   Propagate protected/public classifications through graph edges and
    component ports.
-   Reject any route from `S`, `r_i`, `m_i`, `e_i m_i`, or `t_i` to an
    observable output or tap.
-   Confirm fresh independent nonce and mask generation under the
    simulator's TRNG model.
-   Detect cross-request reuse of nonce/mask values.
-   Inspect internal traces without returning secrets or protected
    values to the client.
-   Return a failure category and safe signal-path explanation.

A pass means the graph satisfies this contest's controlled-leakage
model. It is not a universal proof of physical side-channel security.

**Required organizer decision:** Define the exact protected component
ports before implementation. A recommended rule is that the vault and
response arithmetic handling protected values execute in a trusted
protected region; only designated public ports cross its boundary.
Contestants cannot declare arbitrary wires protected.

## 14. Timing, area, and scoring

Area is computed from the graph:

\[
A=`\sum`{=tex}\_{v`\in`{=tex}`\text{nodes}`{=tex}}`\operatorname{cost}`{=tex}(v).
\]

A delay node of `d` cycles costs `5d` G. Reject negative, non-integer,
or out-of-range delays.

Measure latency from request acceptance to the matching output triple
using a documented cycle convention. Measure II after pipeline fill over
enough requests to observe sustained output spacing. Account for each
non-pipelined unit's busy period.

If functional verification and security audit both pass:

\[ `\text{Score}`{=tex}=`\frac{10,000}{A\cdot II}`{=tex}. \]

Otherwise, score is zero. Use full precision for ranking and round only
for display. Recommended tie-break: lower area, then lower output
latency.

## 15. Fairness and deployment safeguards

-   Pin challenge and evaluator versions throughout the event.
-   Store each submitted graph and its cryptographic hash.
-   Use hidden randomized tests, not only client-side checks.
-   Make reruns deterministic for a stored graph and test seed.
-   Rate-limit submissions and bound graph size, cycles, and delay
    parameters.
-   Never return secrets or protected traces in error messages.
-   Log evaluator version, test-suite version, submission hash, and
    score.
-   Publish rules for ties, outages, appeals, and deadlines.
-   Test with known-good, functional-but-insecure, misaligned, and
    malformed reference circuits.

## 16. Pre-launch checklist

-   [ ] Public group parameters and arithmetic are specified.
-   [ ] Hash input encoding and hash-to-scalar rules are fixed.
-   [ ] Verifier equation matches the response convention.
-   [ ] Every component has exact ports, types, latency, initiation
    interval, and cost.
-   [ ] Protected-region boundaries are fixed and server-enforced.
-   [ ] Request identity is preserved through every component and delay.
-   [ ] Functional verifier catches incorrect arithmetic and
    cross-request mixing.
-   [ ] Security audit catches protected-signal exposure and nonce/mask
    reuse.
-   [ ] Area, latency, and II are measured separately.
-   [ ] Server revalidates every browser-submitted graph.
-   [ ] Reference submissions have been tested end-to-end.
-   [ ] Participants are told exactly what the attacker can observe.

## References

1.  F. Hao, [RFC 8235: Schnorr Non-interactive Zero-Knowledge
    Proof](https://www.rfc-editor.org/rfc/rfc8235.html), RFC Editor,
    September 2017.
2.  This is a simplified educational construction. The organizers must
    finalize the group, encoding, parameters, and verifier behavior
    before the event; this document is not a production cryptographic
    implementation.
