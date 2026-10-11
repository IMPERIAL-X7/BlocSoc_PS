# Operation Aegis v2 — The Pipelined ZKP Processor

**Status:** master reference. It supersedes `operation_aegis_the_pipelined_zkp_processor.md`,
`operation_aegis_final_problem_spec.md` and the discussion in `updates.md`.\
**Format:** browser-based drag-and-drop circuit-design challenge, about 50 teams.\
**Companion files:** `reference_solutions.md` (organizer only) and `reference_sim/` (reference simulator).

| Part of this document | Audience | Publish? |
|---|---|---|
| **Part I** — Problem statement (§1–§10) | Contestants | Yes |
| **Part II** — Evaluator contract and scoring calibration (§11–§16) | Organizers | No, not before the event |
| **Part III** — Decision log and open items (§17–§18) | Organizers | No |

---

# Part I — Problem statement (contestant-facing)

## 1. Scenario

You are designing the cryptographic core of the **Aegis Gateway**, an authentication server that
answers a continuous stream of identity requests. For every request, the gateway must prove that it
knows a master secret `S` **without revealing `S`**. It does this by producing a Schnorr-style
zero-knowledge proof.

An adversary has tampered with the supply chain and can record the values on certain wires of your
chip on every clock cycle, across many requests. Your circuit must therefore be:

1. **Correct:** every proof it outputs verifies, and belongs to the right request.
2. **Secure:** the values the adversary can see must not reveal `S`, and randomness must be used properly.
3. **Efficient:** small (gate area), fast to respond (latency) and, in Part B, high-throughput.

You build the circuit by wiring together a fixed set of hardware primitives in a browser editor.

## 2. Notation

All symbols used in this document:

| Symbol | Meaning |
|---|---|
| `q` | A large prime: the order of the group. All **scalar** arithmetic is modulo `q`. |
| `ℤ_q` | The integers `{0, 1, …, q−1}` with addition and multiplication modulo `q`. |
| `p` | A prime with `p = 2q + 1`. Group elements are integers modulo `p`. |
| `𝔾` | The subgroup of order `q` of the multiplicative group modulo `p`. |
| `G` | A fixed public generator of `𝔾`. |
| `G^x` | `G` raised to the power `x`, computed modulo `p`. Here `x ∈ ℤ_q`. |
| `S` | The master secret, `S ∈ ℤ_q`. Stored only inside the `VAULT`. |
| `Y` | The public key, `Y = G^S mod p`. |
| `i` | Request index, `i = 0, 1, 2, …` |
| `ID_i` | The public identifier of request `i`, an integer in `[0, 2^64)`. |
| `r_i` | The nonce of request `i`: a fresh uniform random element of `ℤ_q`. |
| `m_i` | The mask of request `i`: a fresh uniform random element of `ℤ_q`, independent of `r_i`. |
| `C_i, e_i, z_i` | Commitment, challenge and response of request `i` (the required outputs). |
| `V_i` | The masked secret, `V_i = S + m_i mod q` (the `VAULT` output). |
| `H(·)` | The challenge hash (§3.2). Its output is a scalar in `ℤ_q`. |
| `x⁻¹` | The inverse of `x` modulo `q` (exists for every `x ≠ 0`, because `q` is prime). |
| `A` | Total gate area of a circuit, in gate units **G**. |
| `II` | Initiation interval: the number of cycles between consecutive requests (§5.4). |
| `Λ` | Latency in cycles (§5.4). |
| `T_i` | The cycle on which `ID_i` enters the circuit. |
| `J` | The cost of a design (lower is better, §9). |

All times are measured in **clock cycles** (integers). There is no wall-clock time in this contest.

## 3. The cryptography

### 3.1 Required outputs

For each request `i`, the circuit must output the triple `(C_i, e_i, z_i)`, where:

```
C_i = G^(r_i) mod p                         (commitment, a group element)
e_i = H(C_i, ID_i)                          (challenge, in ℤ_q)
z_i = r_i + e_i · S  mod q                  (response, in ℤ_q)
```

### 3.2 The challenge hash

```
H(C, ID) = int( SHA-256( "AEGIS-v2" ‖ bytes(G) ‖ bytes(Y) ‖ bytes(C) ‖ bytes64(ID) ) ) mod q
```

- `‖` is byte concatenation. `"AEGIS-v2"` is the 8 ASCII bytes of that string.
- `bytes(x)` is the fixed-length big-endian encoding of a group element (`⌈log₂ p / 8⌉` bytes).
  `bytes64(ID)` is the 8-byte big-endian encoding of `ID`.
- `int(·)` reads the 32-byte digest as a big-endian unsigned integer.
- The `HASH_256` primitive has the label, `G` and `Y` **built in**. You wire only `C` and `ID`.

### 3.3 Verification

Anyone holding the public key `Y` can check a proof without knowing `S`:

```
G^(z_i)  ≡  C_i · Y^(e_i)   (mod p)
```

This holds because `G^(z_i) = G^(r_i + e_i·S) = G^(r_i) · (G^S)^(e_i) = C_i · Y^(e_i)`.

Recovering `S` from `Y` is the **discrete-logarithm problem**. It is infeasible at the official
parameter size, so publishing `Y`, `C_i`, `e_i` and `z_i` is safe. What is **not** safe is letting
the adversary see internal values that reveal `S` through simple algebra (§4).

### 3.4 Masked computation of the response

The secret never leaves the vault directly. The `VAULT` accepts a mask `m_i` and outputs
`V_i = S + m_i mod q`. The response can then be computed as

```
z_i = (r_i + e_i·V_i) − e_i·m_i   mod q
```

since `(r_i + e_i·(S + m_i)) − e_i·m_i = r_i + e_i·S`.

The order of operations matters for security (§4, Trap 3).

## 4. Threat model and security rules

### 4.1 What the adversary sees

Every wire in your circuit is classified automatically by the evaluator. You cannot label wires yourself.

- **Observable wires**
  - The circuit input `ID_i`.
  - The outputs of `MOD_EXP`, `HASH_256` and `VAULT`.
  - The three circuit outputs `C, e, z`.
  - Any wire computed **only** from observable wires (for example, `e·V`).
- **Protected wires**
  - Every `TRNG` output.
  - Every wire computed from at least one protected wire, unless it is one of the observable cases above.

The adversary records every observable wire, on every cycle, for every request, and can do any
algebra modulo `q` on what they record. The adversary also knows `p, q, G, Y`. They cannot solve
discrete logarithms or break SHA-256.

### 4.2 The security audit

Each wire carrying a scalar is tracked as a **linear form**:

```
value(w) = a_S · S  +  Σ_ρ a_ρ · ρ  +  (public constant)          (mod q)
```

The sum ranges over the TRNG samples `ρ` drawn so far, and the coefficients `a_S, a_ρ` are in `ℤ_q`.
Your circuit **passes the security audit** if and only if all four rules hold:

| Rule | Requirement | Fails, for example, when… |
|---|---|---|
| **R0 Linearity** | No `MOD_MUL` multiplies two values that both depend on `S` or on TRNG samples. | `r · m` is computed |
| **R1 No unmasked secret** | No wire, observable or protected, carries `a·S + constant` with `a ≠ 0` and no TRNG term. | `V − m` (which equals `S`) or `e·V − e·m` (which equals `e·S`) appears on a wire |
| **R2 No algebraic leak** | Over a window of requests, `S` cannot be written as a linear combination of observable wires. | `V − z = (1 − e)·S` when the nonce is reused as the mask |
| **R3 Freshness** | Each TRNG sample is used by exactly one request. | The same mask or nonce is reused across requests |

R3 is a policy rule: some violations, such as plain mask reuse, do not actually leak `S`. The audit
report says which rule failed and on which wire.

## 5. Hardware model

### 5.1 Primitives (available in both parts)

| Primitive | Inputs → output | Function | Latency λ (cycles) | Busy period β (cycles) | Area (G) |
|---|---|---|---|---|---|
| `TRNG` | — → scalar | fresh uniform sample from `ℤ_q` | 5 | 5 | 250 |
| `VAULT` | `m` (scalar) → scalar | `S + m mod q` | 1 | 1 | 100 |
| `HASH_256` | `C` (group), `ID` → scalar | `H(C, ID)`, see §3.2 | 3 | 3 | 150 |
| `MOD_EXP` | `x` (scalar) → group | `G^x mod p` | 10 | 10 | 400 |
| `MOD_MUL` | `a, b` (scalar) → scalar | `a · b mod q` | 2 | 2 | 100 |
| `MOD_ADD` | `a, b` (scalar) → scalar | `a + b mod q` | 1 | 1 | 20 |
| `MOD_SUB` | `a, b` (scalar) → scalar | `a − b mod q` | 1 | 1 | 20 |
| `DELAY(d)` | `x` (any) → same type | outputs `x` exactly `d` cycles later, `d ≥ 1` | `d` | 0 (holds up to `d` values) | `5·d` |

### 5.2 Part B-only primitives and options

| Primitive / option | Function | Latency | Area (G) |
|---|---|---|---|
| `DEMUX_n` (`n ≥ 2`) | sends the value of request `i` to output port `i mod n` | 1 | `10·n` |
| `MUX_n` (`n ≥ 2`) | passes whichever of its `n` inputs is valid this cycle to its output; two valid inputs in the same cycle is an error | 1 | `10·n` |
| `PIPE` depth `k` on `MOD_EXP`, `HASH_256` or `MOD_MUL` (`1 ≤ k ≤ λ`) | the unit is split into `k` stages: busy period becomes `⌈λ/k⌉`, latency becomes `λ + ⌊(k−1)/3⌋` | as stated | `c + round(0.15·c)·(k−1)`, i.e. +60 per extra stage for MOD_EXP, +22 for HASH, +15 for MUL |

`TRNG`, `VAULT`, `MOD_ADD`, `MOD_SUB` cannot be pipelined. (A TRNG's speed is limited by its
physical entropy source, and the others already have `β = 1`.)

**Round-robin copies.** Every `TRNG` has two settings:
- a **fire offset** `φ`, an integer that may be negative. The TRNG outputs its sample for request `i` at cycle `T_i + φ`;
- an optional **stride** `(n, j)`. The TRNG then fires only for requests with `i mod n = j`.

This is how `n` TRNG copies feed one `MUX_n`.

### 5.3 Timing semantics

1. **Clocked, pulse semantics.** A value is on a wire for **exactly one cycle**.
   - A unit starts on cycle `t` when **all** its inputs carry a value on cycle `t`.
   - Its output appears **only** on cycle `t + λ`.
   - `DELAY` is the only element that stores values.
2. **Request tags.** Every value carries the index `i` of its request (tags are free).
   - A unit whose inputs carry **different** tags is an error: the circuit mixes requests.
   - A unit that receives **some but not all** inputs on a cycle is an error: the inputs are desynchronized (Trap 1).
3. **Busy period.** After a unit copy starts, it cannot start again for `β` cycles. Starting earlier is a correctness error, not a slowdown: the unit would have to drop or overwrite work in progress. So every unit must satisfy `β ≤ II`, directly, through PIPE, or through copies behind DEMUX/MUX.
4. **Wiring.**
   - Every input port takes exactly one wire.
   - An output may fan out to any number of inputs for free.
   - The circuit must have no cycles, and port types must match.
5. **No precomputation of the commitment.** `MOD_EXP` for request `i` may not start before cycle `T_i`.
   TRNGs may fire before `T_i`.

### 5.4 Throughput and latency

- **Initiation interval `II`.** You declare an integer `II`, and the testbench injects `ID_i` at cycle
  `T_i = T_0 + i·II`. Your circuit must handle that rate indefinitely.
  - **Part A:** `II = 10` (fixed).
  - **Part B:** you choose `1 ≤ II ≤ 9`.
- **Latency `Λ`** = the largest value, over all requests `i`, of
  (the cycle on which the last of `C_i, e_i, z_i` appears) − `T_i`.
  The three outputs need **not** appear in the same cycle.
- **Area `A`** = the sum of the areas of every placed component, including every copy, every DELAY, MUX and DEMUX, and every PIPE stage.

## 6. The two parts

| | **Part A — Baseline** | **Part B — Throughput** |
|---|---|---|
| Allowed | §5.1 primitives only | §5.1 + §5.2 (MUX, DEMUX, PIPE) |
| `II` | fixed at 10 | declared, `1 ≤ II ≤ 9` |
| Must be correct | yes | yes |
| Must be secure | no, but secure designs score far more | **yes**, insecure scores 0 |
| Cost `J` | `A · Λ` | `A^1.5 · II · Λ` |

A team may submit to both parts. **Final score = max(Part A points, Part B points).**

## 7. Your task

Build a circuit that, for a continuous stream of requests:

1. Draws a fresh nonce `r_i` and a fresh, independent mask `m_i` from TRNGs.
2. Computes `C_i = G^(r_i)` and `e_i = H(C_i, ID_i)`.
3. Obtains `V_i = S + m_i` from the `VAULT`. Using the vault is the only way to bring `S` into the circuit.
4. Computes `z_i = r_i + e_i·S mod q` from `V_i`, `m_i`, `r_i` and `e_i` without breaking rules R0–R3.
5. Outputs `(C_i, e_i, z_i)` for every request, each exactly once.
6. Aligns all operands with `DELAY`s so that every unit sees same-request inputs on the same cycle.
7. Minimizes the cost `J` of its part.

Forbidden: hard-coded outputs, constants in place of randomness, bypassing the vault, mixing
requests, and exploiting differences between the local preview and the server evaluator.

## 8. Common traps

**Trap 1 — Pipeline desynchronization.** `C_i` is ready 10 cycles after `MOD_EXP` starts, but `ID_i`
arrives at `T_i`. Wiring `ID` straight into `HASH_256` makes the hash see `ID_i` with no `C`, or with
`C` from a different request. The evaluator reports a desync or mixed-request error. Fix: delay
`ID` until it meets `C_i`.

**Trap 2 — Saving TRNGs by reusing randomness.** TRNGs are expensive, but every shortcut below leaks `S`:

- *Nonce reuse* (`r_i = r_j`, `e_i ≠ e_j`): `z_i − z_j = (e_i − e_j)·S`, so `S = (z_i − z_j)·(e_i − e_j)⁻¹`.
- *Nonce as mask* (`m_i = r_i`): `V_i − z_i = (1 − e_i)·S`, so `S = (V_i − z_i)·(1 − e_i)⁻¹`.
- *Previous nonce as mask* (`m_i = r_(i−1)`): `V_i − z_(i−1) = (1 − e_(i−1))·S`.

Plain mask reuse (`m_i = m_j`) leaks nothing algebraically, because `V_i = V_j` only shows that
the mask repeated. It is still forbidden (R3).

**Trap 3 — Unmasking too early.** Computing `V − m` gives exactly `S` on a wire. Computing
`e·V − e·m` gives `e·S` on a wire. Both violate R1, even though the final `z` is correct and
cheaper to compute. The nonce must be added **before** the mask is removed:
`(r + e·V) − e·m`, or equivalently `(r − e·m) + e·V`.

Also keep in mind: if `t = r + e·V` were observable, then `t − z = e·m` would reveal `m`, and
`V − m` would reveal `S`. Wires derived from TRNG outputs are protected for this reason (§4.1).

## 9. Scoring

Each part has a fixed **points band**. Where you land inside the band depends on how close your cost `J`
is to the best-known cost `J*` for that category, measured on a **log scale**:

```
Points = lo + (hi − lo) · clip( 1 − ln(J / J*) / ln R ,  0,  1 )
```

| Category | Condition | Band `[lo, hi]` | `J` | `R` |
|---|---|---|---|---|
| — | fails correctness | 0 | — | — |
| Part A, insecure | correct, fails audit | `[5, 15]` | `A · Λ` | 2.0 |
| Part A, secure | correct, passes audit | `[20, 50]` | `A · Λ` | 1.3 |
| Part B | correct **and** passes audit | `[70, 100]` | `A^1.5 · II · Λ` | 3.0 |

- `J*` is the lowest cost known in that category: the lower of the organizers' reference design and the best submission so far.
  The leaderboard is recomputed whenever `J*` improves.
- `R` is how many times worse than `J*` your cost can be before you drop to the bottom of the band.
  For example, a secure Part A design whose `J` is 30% above `J*` gets 20 points.
- The bands don't overlap: every Part B solution outranks every Part A solution.
- **Ties:** equal points are broken by lower `J`, then by earlier submission time.

## 10. Submission workflow

1. Build the circuit in the browser editor. The palette shows only the primitives allowed for the chosen part.
2. Set every TRNG's fire offset `φ` (and stride, if used), every DELAY length, every PIPE depth, and, for Part B, `II`.
3. Run the local preview, which shows timing, tag flow, area and an audit preview.
4. Submit. The server re-runs everything and its result is authoritative.
5. Read the report: correctness, security (which rule failed, on which wire), `A`, `II`, `Λ`, `J` and points.
6. Revise and resubmit until the deadline (rate limits apply).

---

# Part II — Evaluator contract (organizers only)

## 11. Official parameters

- `q`: a 256-bit prime with `2^256 − q < 2^129`, such that `p = 2q + 1` is also prime. `G = 4`, which is a
  quadratic residue and therefore generates the order-`q` subgroup. Generate these once, publish them, and pin them.
- Why `q` must be that close to `2^256`: `e = h mod q` for a uniform 256-bit `h` then has statistical distance
  at most `(2^256 − q)/2^256 < 2^-127` from uniform on `ℤ_q`.
- `S` is drawn uniformly from `ℤ_q \ {0}` per test batch, and `Y = G^S`.
- With TRNG outputs uniform on `ℤ_q`, `V_i = S + m_i` is uniform and independent of `S` (a one-time pad in `ℤ_q`).
- `e_i = 0` happens with probability `1/q`, which is negligible, so it needs no special handling.
- The reference simulator uses a 62-bit `q` for speed. **The official evaluator must use the full-size
  parameters**, because the probability arguments above (and the infeasibility of brute-forcing `S` from `Y`)
  depend on `q` being large.

## 12. Circuit graph format and validation

- A submission is a versioned JSON graph containing:
  - `nodes`: id, type and config (`d`, `k`, `n`, `φ`, stride);
  - `edges`: (node, port) → (node, port);
  - `outputs`: `C`, `e` and `z`, each mapped to a (node, port);
  - `part` and the declared `II`.
- **Reject** the graph if it has:
  - unknown types, or Part B components in Part A;
  - unconnected or doubly connected input ports, or type mismatches;
  - cycles in the graph, or `d < 1`;
  - `k` outside `[1, λ]`, or a `PIPE` on a unit that can't be pipelined;
  - more nodes or total delay than the published limits;
  - an out-of-range `II`.
- The server computes `A`, `Λ`, the audit and the points itself. It never trusts values reported by the client.

## 13. Correctness check

1. Pick a fresh `S`, compute `Y`, and draw `N ≥ 200` random IDs. Inject `ID_i` at `T_i = T_0 + i·II`.
2. Simulate cycle by cycle with the §5.3 semantics, raising errors on desync, mixed tags, busy conflicts and MUX collisions.
3. Each output port must emit exactly one value per tag. Check `C_i = G^(r_i)`, `e_i = H(C_i, ID_i)`,
   `z_i = r_i + e_i S mod q` and `G^(z_i) = C_i·Y^(e_i)`. Here `r_i` is the sample of the TRNG that feeds `MOD_EXP`.
4. Check `MOD_EXP` start ≥ `T_i` for every request (the no-precomputation rule).
5. `Λ` = the largest over `i` of (last output cycle − `T_i`), measured after the pipeline has filled.

## 14. Security audit

The audit is deterministic and runs the same JavaScript in the browser (preview) and in Node (authoritative).

- **Linear forms.** Represent each scalar wire as a sparse vector over `{S} ∪ {ρ : TRNG samples}`, in BigInt modulo `q`.
  The propagation rules are:

  | Component | Output form |
  |---|---|
  | `TRNG` | a new variable `ρ` (one per sample, tagged with its request) |
  | `VAULT(m)` | `form(m) + 1·S` |
  | `MOD_ADD` / `MOD_SUB` | `form(a) ± form(b)` |
  | `MOD_MUL` | if one input has the zero form (it is public), scale the other input's form by that input's concrete value; if both forms are nonzero, fail R0 |
  | `MOD_EXP`, `HASH_256` | zero form (declassified) |
  | `DELAY` / `MUX` / `DEMUX` | identity |

- **Observability** is propagated as in §4.1.
- **R1:** scan every scalar wire value during simulation.
- **R2:** stack the forms of all observable scalar wires over a window of 20 requests. Fail if the unit vector of `S`
  lies in their span. To test this, compare rank(M) with rank(M with the S unit vector appended), using Gaussian
  elimination modulo `q`.
- **R3:** track which request uses each sample `ρ`. Fail if any sample is used by more than one request.
- **Report** the failing rule and wire id. Never return `S`, TRNG values or protected wire values to the client.
- A pass means the design is secure **under this contest's model**. It is not a proof of physical side-channel security.

## 15. Scoring constants and their calibration

| Category | `J*` (reference) | Reference design |
|---|---|---|
| Part A, insecure | `1165 · 16 = 18 640` | A3: `VAULT(r)` |
| Part A, secure | `1525 · 17 = 25 925` | A1: canonical datapath |
| Part B | `1585^1.5 · 5 · 17 ≈ 5.364 × 10^6` | B1: A1 with `PIPE(MOD_EXP, 2)` |

**How the constants were chosen:**

- **`A^1.5` in Part B.** With `A^1` the design `II = 1` wins outright, because `A · II` doesn't change when you
  add copies. With `A^1.5`, four different architectures finish within 7% of each other:

  | II | Score relative to the best |
  |---|---|
  | 5 | 1.000 |
  | 2 | 0.975 |
  | 1 | 0.961 |
  | 3 | 0.928 |

  This held across all the MUX costs (5–20 G per way) and register costs (10–25%) we tested.
- **Bands and `R`.** We ran a Monte Carlo of 50-team events. Simulated designs were optimal designs plus random
  waste: an average of 8 extra delay cycles, a 30% chance of a spare unit, and a 50% chance of a schedule 1–5 cycles late.

  | Category | 5th percentile | Median | 95th percentile |
  |---|---|---|---|
  | Part A, insecure | 7.2 | 11.2 | 14.8 |
  | Part A, secure | 20.0 | 37.3 | 49.6 |
  | Part B | 73.8 | 88.8 | 97.0 |

  In a typical field of 8 failing teams, 15 insecure-A, 17 secure-A and 10 Part B teams, the event average is
  about 33, and about 59% of secure-A teams score above it.
- **Removing MUXes was evaluated and rejected.** Without them, Part B has a single answer (`II = 5`), because
  TRNGs can't be pipelined and a TRNG bank needs a MUX.

## 16. Reference solutions

Full diagrams, schedules and costs are in `reference_solutions.md`. Every result below comes from the simulator in `reference_sim/`.

| ID | Design | II | A | Λ | Correct | Secure | Points |
|---|---|---|---|---|---|---|---|
| A1 | canonical `(r + eV) − em` | 10 | 1525 | 17 | ✓ | ✓ | 50.0 |
| A2 | `(r − em) + eV`, outputs aligned (wasteful) | 10 | 1580 | 17 | ✓ | ✓ | 45.9 |
| A3 | `VAULT(r)`, `V − r` | 10 | 1165 | 16 | ✓ | ✗ R1, R2 | 15.0 |
| A-vm | `z = r + e(V − m)` | 10 | 1420 | 16 | ✓ | ✗ R1 | 12.1 |
| B1 | A1 with `PIPE(EXP, 2)` | 5 | 1585 | 17 | ✓ | ✓ | 100.0 |
| B2 | TRNG banks ×3, `PIPE(EXP, 5)`, `PIPE(HASH, 2)` | 2 | 2857 | 18 | ✓ | ✓ | 99.3 |
| B4 | TRNG banks ×5, `PIPE(EXP, 10 / HASH, 3 / MUL, 2)` | 1 | 4269 | 20 | ✓ | ✓ | 98.9 |
| B3 | II = 1 by copying units only | 1 | 8175 | 23 | ✓ | ✓ | 70.0 |

---

# Part III — Decision log and open items

## 17. Decisions

| # | Decision | Reason |
|---|---|---|
| D1 | Rename the modulus: `q` is the group order (scalars), `p = 2q + 1` is the group modulus. Publish `Y = G^S` and the verifier equation. | The original `Q` mixed the two up, and there was no way to verify a proof. |
| D2 | Drop "the attacker sees every wire". Observability is derived automatically (§4.1). | If `r` or `m` is visible, `S = (z − r)·e⁻¹` or `S = V − m` immediately, so no design could ever be secure. |
| D3 | Rewrite Trap 2 around nonce reuse, nonce-as-mask and previous-nonce-as-mask. Mask reuse becomes a policy violation (R3). | With fresh nonces and a protected mask, mask reuse does not leak `S`. The original claim was false. |
| D4 | Rewrite Trap 3 as "no unmasked `S` or `e·S` on any wire" (R1). | Reordering operations hides nothing if every wire is visible. R1 is enforceable, and it blocks the `V − m` shortcut, which R2 alone would allow. |
| D5 | Use a deterministic linear-form audit (R0–R3) instead of LLM review. | It is reproducible and can't be manipulated by text in the design, and it runs as about 100 lines of JS in both browser and server. |
| D6 | Fix the hash encoding and the hash-to-scalar rule, and require `q` close to `2^256`. | The two old specs disagreed on the hash input, and reducing mod `q` has noticeable bias otherwise. |
| D7 | Score on `II`, not on "bottleneck latency". Separate `Λ`, `II` and `A`. | The original formula mixed up latency and throughput. |
| D8 | Units are non-pipelined (`β = λ`) by default, and have an explicit busy-period rule. | Without it, II was ambiguous and teams could compute different scores for the same circuit. |
| D9 | Measure everything in clock cycles. | The simulator works in cycles, milliseconds would need a clock frequency we don't model, and ratio-based scoring doesn't depend on units anyway. |
| D10 | Use pulse semantics: DELAY is the only storage. | It makes alignment a precise scheduling problem with no ambiguity about how long values persist. |
| D11 | The outputs `C, e, z` need not appear in the same cycle. | Request tags already match them up, so aligning them would be wasted area (+55 G). |
| D12 | No precomputation of `C`, though TRNGs may fire early. | With precomputation, `MOD_EXP` drops off the latency path, latency stops varying between designs, and the latency term becomes meaningless. |
| D13 | Teams declare an integer `II`, and the testbench injects at that rate. | No handshake logic is needed, and there is no disputed "measured II". |
| D14 | Two parts: A uses base primitives with `II = 10` fixed; B adds MUX, DEMUX and PIPE with `II ≤ 9`. | Without MUXes, replicated units can't be built at all. Part B needs `II < 10` so that resubmitting a Part A design earns nothing there. |
| D15 | Part A: correct only gives 5–15 points, correct and secure gives 20–50. Part B: must be both, 70–100. Final score = max. | The organizers wanted a ladder: insecure A low, secure A around average, Part B very high. |
| D16 | Cost: `J_A = A·Λ` and `J_B = A^1.5·II·Λ`. | Part A's II is fixed. In Part B, area to the power 1 makes `II = 1` trivially optimal (§15). |
| D17 | Points use a log scale within the band, with `R_A,insecure = 2`, `R_A,secure = 1.3`, `R_B = 3`. | Raw cost ratios bunch near 1, and these values spread simulated teams across each band (§15). |
| D18 | `J* = min(reference, best submitted)`, recomputed live. | Scores stay bounded, and a team that beats the reference gets credit for it. |
| D19 | Keep general MUX/DEMUX rather than offering only `TRNG_BANK`. | MUXes are what make `II < 5` possible, and copying compute units is a useful dominated trap (B3 scores 70). |
| D20 | `PIPE` cost and latency, and MUX cost, as in §5.2. TRNG and VAULT can't be pipelined. | These are the assumptions §15 was calibrated on. Changing them requires re-running the optimizer. |

## 18. Open items before launch

- [ ] Generate and publish `p, q, G`. Implement the hash exactly as in §3.2 and test it against a reference vector.
- [ ] Add the "MOD_EXP starts ≥ `T_i`" check to the simulator (not enforced yet).
- [ ] Port `reference_sim/` to the production JavaScript evaluator and confirm it reproduces §16 exactly.
- [ ] Concern: the Part B optimum (B1) is the Part A optimum plus a single PIPE split, which is easy to find.
      Optionally change a primitive's timing (e.g. TRNG `β = 4`) and recalibrate.
- [ ] Dry run with 4–5 volunteers. Adjust `R` if their scores pile up at a band's floor or ceiling.
- [ ] Publish graph-size limits, the submission rate limit, the deadline, and the outage and appeal rules.
- [ ] Decide whether to publish starter examples. Suggested: a deliberately desynchronized circuit and A2.
      Never publish A1 or B1.
