this is the problem statement for a event that im planning in my college. it is supposed to have like ~50 submissions(circuits made by students, and then evaluated) go through it logically and check how is it?(the mathematical soundness and correctness. also check if the answer is not trivial enough that many would come to the most optimum soln. very quickly).
Also i've a doubt in the maths a bit. in trap 2, isnt r1, r2 different which doesnt let the values get exposed? like walk me through the trap with example

I've gone through the problem statement for Operation Aegis: The Pipelined ZKP Processor. My main concern is that this is not just a circuit-optimization problem: it combines cryptographic correctness, side-channel-style algebraic security, hardware scheduling, and an optimization objective. That's a good foundation for a college event, but there are a few mathematical inconsistencies that could make the leaderboard unfair or allow students to exploit ambiguities rather than solve the intended problem.


\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\

I'll first address your doubt about Trap 2, because it exposes an important issue in the current statement. Then I'll evaluate the mathematics, the traps, and whether the challenge is difficult enough for around 50 submissions.

## 1. Trap 2: Aren't \\(r_1\\) and \\(r_2\\) different?

Yes. The nonces \\(r_1\\) and \\(r_2\\) are supposed to be different. But that alone does not necessarily prevent leakage. The more important question is whether the attacker can observe enough information to eliminate the nonces and recover the secret.

Your statement gives the attacker the following values:

\\[ \begin{aligned} V &= S+m\\\ z_i &= r_i+e_iS \pmod Q\\\ C_i &= G^{r_i}\pmod Q\\\ e_i &= H(C_i\parallel ID_i) \end{aligned} \\]

Here, \\(V\\) is the masked secret, \\(m\\) is the mask, and \\(r_i\\) is the fresh nonce for authentication \\(i\\).

The statement claims that reusing \\(m\\) lets an attacker cross-reference two responses and recover \\(S\\). Let's test that claim algebraically.

### A concrete example

For simplicity, work modulo \\(101\\), and suppose the secret and reused mask are:

\\[ S=17,\qquad m=8 \\]

The vault outputs:

\\[ V=S+m=17+8=25\pmod{101} \\]

Now consider two authentications with different nonces and challenges.

| Value                               | Authentication 1 | Authentication 2 |
| ----------------------------------- | ---------------- | ---------------- |
| Secret \\(S\\)                      | 17               | 17               |
| Mask \\(m\\)                        | 8                | 8                |
| Nonce \\(r_i\\)                     | 12               | 31               |
| Challenge \\(e_i\\)                 | 3                | 7                |
| Response \\(z_i=r_i+e_iS\bmod101\\) | 63               | 49               |

Check the responses:

\\[ z_1=12+3(17)=63\pmod{101} \\]

\\[ z_2=31+7(17)=150\bmod101=49 \\]

Notice that the nonces are different, but the masked secret is the same: \\(V=25\\) in both authentications.

However, if the attacker sees only \\(V,z_1,z_2,e_1,e_2\\), the two equations are

\\[ \begin{aligned} 63 &= r_1+3S \pmod{101}\\\ 49 &= r_2+7S \pmod{101}. \end{aligned} \\]

There are two unknown nonces and one unknown secret. These equations alone do not uniquely determine \\(S\\).

For example, choosing \\(S=10\\) would also be consistent with the observed responses if \\(r_1=33\\) and \\(r_2=80\\). The attacker cannot distinguish these possibilities from those equations alone.

So your intuition is correct: different nonces prevent the straightforward cancellation that would occur if the same nonce were reused. Trap 2, as currently written, does not demonstrate that reusing \\(m\\) necessarily exposes \\(S\\).

### But there's a bigger problem with the trap

Your threat model says the attacker records every internal wire. That changes the answer dramatically.

If the attacker sees \\(r_1\\), \\(z_1\\), and \\(e_1\\), then, whenever \\(e_1\\) has a multiplicative inverse modulo \\(Q\\),

\\[ \boxed{S=(z_1-r_1)e_1^{-1}\pmod Q} \\]

In our example:

\\[ S=(63-12)\cdot3^{-1}\pmod{101} \\]

Since \\(3^{-1}=34\bmod101\\),

\\[ S=51\cdot34\bmod101=17. \\]

The attacker recovers the secret from one authentication, regardless of whether the mask is reused.

Similarly, if the attacker sees both \\(V=S+m\\) and \\(m\\), they can simply compute

\\[ \boxed{S=V-m\pmod Q}. \\]

This is the fundamental contradiction in the current statement: the security model exposes the very values that the proposed masking technique needs to keep hidden. Trap 2 cannot be repaired merely by changing how frequently the mask is refreshed.

## 2. Full mathematical audit of the problem

Here's how I would assess the current specification if I were reviewing it before launching the event.

Critical: The security model makes the task impossible

If every wire is observable, the attacker can read \\(r\\), \\(m\\), or other intermediate values that reveal \\(S\\). The stated masking approach cannot guarantee zero leakage under this model.

Critical: Trap 2's claimed attack is not established

Reusing \\(m\\) does not, by itself, establish the claimed recovery of \\(S\\) from the two response equations when the nonces differ. The statement needs a specific leakage equation or attack.

Critical: Trap 3 contradicts the stated threat model

It says the mask is known to the attacker, then suggests a better order of arithmetic can prevent leakage. If all intermediate wires are recorded, rearranging the operations does not hide the intermediate values.

Major: The modular arithmetic and cryptographic parameters are underspecified

The statement does not fully define the group, the modulus \\(Q\\), the nonce domain, or how the 256-bit hash output becomes a valid challenge.

Major: The hardware scoring model is ambiguous

Latency, pipeline initiation interval, hardware sharing, and the meaning of a primitive's gate cost need to be distinguished.

### A. Is the underlying ZKP mathematically correct?

The equations are recognizable as a Schnorr-style identification protocol, provided the group and arithmetic are defined correctly.

The intended construction is:

\\[ C=G^r,\qquad e=H(C\parallel ID),\qquad z=r+eS\pmod q. \\]

A verifier would normally have a public key

\\[ Y=G^S \\]

and check

\\[ \boxed{G^z\stackrel{?}{=}C\\,Y^e}. \\]

This verification equation works because

\\[ G^z=G^{r+eS}=G^r(G^S)^e=C\\,Y^e. \\]

The problem statement currently omits the public key and verification equation. It asks students to calculate \\(C,e,z\\), but doesn't explicitly explain how a verifier checks the response.

I'd also change the modulus notation from \\(Q\\) to \\(q\\) if you're using the standard Schnorr convention: \\(q\\) is the order of the subgroup in which the exponents and responses are computed.

You need to specify:

- A group in which \\(G\\) has order \\(q\\).
- \\(S,r\in\mathbb Z_q\\), with the nonce sampled securely from the appropriate domain.
- Challenge derivation with a defined encoding and reduction into \\(\mathbb Z_q\\), if the hash output is not already in that domain.
- Whether \\(C\\), \\(e\\), and \\(z\\) are public outputs, as expected in this protocol.

One nuance: the construction is a standard Schnorr-style proof only under the appropriate assumptions and protocol details. Calling the three equations alone a complete ZKP specification leaves room for ambiguity.

### B. Is the masked-secret transformation correct?

Your Trap 2 uses the identity

\\[ V=S+m\pmod q. \\]

Therefore,

\\[ S=V-m\pmod q \\]

and the response can be calculated as

\\[ \begin{aligned} z&=r+eS\\\  &=r+e(V-m)\\\  &=r+eV-em\pmod q. \end{aligned} \\]

The arithmetic is correct.

The problem is not the identity; it is which intermediate values the attacker can observe. If both \\(V\\) and \\(m\\) are exposed, this representation offers no secrecy. If \\(m\\) remains protected and the leakage model is carefully defined, masking can be meaningful—but that is a different threat model from recording every wire.

### C. Is Trap 3 actually a valid trap?

The statement says students should multiply \\(V\\) by \\(e\\), multiply \\(m\\) by \\(e\\), then subtract, but warns that this leaks the secret. It then suggests arranging the computation so the nonce \\(r\\) absorbs intermediate values first.

There are two separate issues here.

1. The algebra: \\(e(V-m)=eV-em\\) is valid modulo \\(q\\). Adding \\(r\\) before or after the subtraction gives the same final answer.
2. The security: If the attacker observes all the intermediate values, adding \\(r\\) earlier does not make those values disappear from the attacker's logs.

You could turn this into a valid engineering trap if you define a specific leakage model in which certain intermediate values are protected and others are observable. Without that distinction, the purported fix is not mathematically justified.

## 3. Will students find the optimum solution too quickly?

My assessment: the current version is more likely to produce confusion or a zero-score contest than a meaningful optimization competition. But with a few changes, it could work very well for approximately 50 teams.

The difficulty should come from finding the right trade-off among security, throughput, and area—not from guessing which interpretation of an ambiguous security rule the judges intended.

### What makes the problem easy, and what makes it difficult?

| Element                            | Current difficulty              | My assessment                                                      |
| ---------------------------------- | ------------------------------- | ------------------------------------------------------------------ |
| Aligning pipeline stages           | Easy–moderate                   | Mostly a scheduling exercise once latency is known                 |
| Computing \\(C,e,z\\) correctly    | Easy                            | Direct translation of the equations                                |
| Reusing a mask                     | Ambiguous                       | The stated failure is not mathematically demonstrated              |
| Expanding one TRNG into many masks | Potentially difficult           | Needs precise rules for secure mask generation                     |
| Optimizing gate cost               | Moderate                        | Can become a simple arithmetic minimization if all costs are fixed |
| Optimizing throughput              | Moderate                        | Depends heavily on whether operations can be pipelined or shared   |
| Security audit                     | Currently impossible to satisfy | The threat model exposes secret-recovering intermediate values     |

### The biggest concern: everyone may converge on the same design

Suppose the security problem is fixed and every primitive has fixed cost and latency. Students can derive the dependency graph:

TRNG → nonce \\(r\\)

MOD_EXP → commitment \\(C\\)

HASH → challenge \\(e\\)

Response computation → \\(z\\)

The masked-secret path must join the response computation without exposing the secret or its mask.

Once the critical path is established, the remaining work is mostly delay alignment, mask scheduling, and resource allocation.

If every team has access to the same primitives, a deterministic simulator, and a fixed scoring formula, the best architecture may be discovered quickly. That is not necessarily bad for a college event, but it could make the top submissions nearly identical.

The challenge needs some real design choices that affect the score.

## 4. How I'd redesign it for 50 submissions

I'd keep the theme, the primitive library, the three traps, and the efficiency leaderboard. I'd change the following aspects.

### 1. Make the security model satisfiable

Choose one of these approaches:

- Option A — Controlled leakage: The attacker sees all explicitly designated observable wires, but certain protected state or mask-generation operations are trusted. Specify exactly which values are observable.
- Option B — Formal masking rules: Require a documented masking construction and define what the audit checks, including which intermediate expressions are forbidden from revealing \\(S\\).

Do not describe the attacker as observing every wire while simultaneously relying on hidden masks. Those requirements conflict.

For an event, Option A will probably be easier to implement and judge consistently.

### 2. Make mask reuse a genuine mathematical problem

Define what the attacker observes for two authentications and give the audit a concrete leakage criterion.

For example, if you want to test the effect of mask reuse, the judge can compare designs that reuse a mask with designs that use independent masks under a specified leakage model. The audit must demonstrate whether the observable equations uniquely determine \\(S\\); it should not simply reject every repeated mask by assumption.

Also specify whether the attacker sees the mask \\(m\\) itself. If yes, the proposed masked-secret construction is immediately broken. If no, explain how the mask reaches the vault without becoming observable.

### 3. Define the hardware architecture precisely

Your current primitive table gives latency but not necessarily throughput.

These are different quantities:

- Latency: How many cycles an operation takes to produce a result.
- Initiation interval (II): How many cycles must elapse before the same hardware unit can accept another operation.
- Resource count: How many copies of a primitive are available.
- Area: Whether gate costs are charged per unit, per pipeline stage, or per shared component.

For example, a 10-cycle modular exponentiation unit might accept a new request every cycle if fully pipelined, or only every 10 cycles if it is non-pipelined. Both implementations could have a latency of 10 cycles, but their throughput would differ drastically.

If you don't specify this, two teams could construct equally valid circuits and calculate completely different scores.

### 4. Fix the scoring objective

Your current score is

\\[ \text{Score}=\frac{10{,}000}{A\cdot II} \\]

where \\(A\\) is total gate cost and \\(II\\) is the initiation interval, assuming that the defined bottleneck latency really represents the interval between outputs.

I would rename the variable to `Initiation Interval` rather than `Bottleneck Latency`.

Also decide whether the competition rewards area efficiency, raw throughput, or a balance of both. Your current formula rewards the product of area and initiation interval; it does not independently reward latency to the first output.

### 5. Introduce multiple Pareto-optimal solutions

To make the event interesting, add at least one meaningful resource constraint or trade-off. For instance:

- A fixed maximum gate budget.
- A limit on the number of TRNG units.
- A restriction on the number of simultaneous modular multiplications.
- A maximum permissible initiation interval.

These are examples of constraints you could introduce, not requirements of the current problem.

The aim is to prevent the competition from reducing to simply using the most expensive components everywhere or choosing the smallest circuit without regard to throughput.

## 5. A practical event structure

For roughly 50 submissions, I'd recommend an automated evaluator with three distinct stages.

1. Functional verification

   Feed multiple test vectors into each circuit and check that the generated \\(C,e,z\\) values satisfy the specification and verification equation.
2. Security audit

   Analyze the designated observable wires and check whether the allowed leakage equations reveal the secret. Make the audit deterministic so students can reproduce their results.
3. Efficiency ranking

   For submissions that pass both checks, calculate area, initiation interval, and score. Report these values separately so the leaderboard is explainable.

I'd also release a few small example circuits before the event: one that is functional but insecure, one that is secure but inefficient, and one that is fully valid but not optimal. These examples would make the rules easier to understand without giving away the best design.

## My final verdict

The idea is promising, especially because it forces students to think about both cryptographic security and hardware architecture. But I would not run the current statement unchanged.

The priority order should be:

1. Fix the impossible all-wires-visible threat model.
2. Rewrite Trap 2 with a demonstrable attack.
3. Replace Trap 3's order-of-operations claim with a valid leakage constraint.
4. Specify group arithmetic and verification.
5. Define initiation interval, resource sharing, and the scoring rules.
6. Test the resulting problem on a few sample designs before releasing it to all teams.

The most important takeaway from your question is that different nonces do not automatically make mask reuse safe, but mask reuse does not automatically prove leakage either. The exact observable equations determine which claim is true. That distinction is what will make your event mathematically rigorous rather than merely cryptography-themed.

\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\

um, few doubts before we restructure this. if a verifier has Y = G^S and G is public (and we know modulo q) then cant it brute and find S and leak it at the first place?

\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\

Good question. You're thinking about the right attack surface. The answer is: yes, in principle, an attacker can try to recover \\(S\\) from \\(Y=G^S\\), but for a properly chosen cryptographic group, this is designed to be computationally infeasible.

The key distinction is between ordinary brute force and the discrete logarithm problem.

## 1. Why doesn't knowing \\(Y\\) reveal \\(S\\)?

Suppose the public parameters are

\\[ Y=G^S\bmod p \\]

where \\(G\\), \\(Y\\), and \\(p\\) are public, and \\(S\\) is the secret.

For a toy example, let

\\[ p=23,\quad G=5,\quad S=6. \\]

Then

\\[ Y=5^6\bmod23=8. \\]

An attacker knows \\(5\\), \\(23\\), and \\(8\\), and wants to recover \\(S\\).

They could try successive exponents:

| Candidate \\(s\\) | \\(5^s\bmod23\\) |
| ----------------- | ---------------- |
| 1                 | 5                |
| 2                 | 2                |
| 3                 | 10               |
| 4                 | 4                |
| 5                 | 20               |
| 6                 | 8                |

They find \\(S=6\\). This is trivial because the example uses a tiny group.

Real cryptographic systems use groups large enough that searching all possible exponents is infeasible.

## 2. The discrete logarithm problem

Given

\\[ Y=G^S, \\]

recovering \\(S\\) is called the discrete logarithm problem (DLP):

\\[ \boxed{S=\log_G Y} \\]

This is different from ordinary logarithms. There is no generally efficient classical algorithm known for solving the DLP in appropriately selected groups of cryptographic size.

For example, in a well-chosen group with a roughly 256-bit prime order, \\(S\\) has around \\(2^{256}\\) possible values. Naive exhaustive search would require an infeasible number of operations. Generic algorithms such as Pollard's rho can reduce the work to roughly \\(2^{128}\\) group operations, which is still considered infeasible with current classical computing capabilities.

The exact security depends on the group, its structure, and the algorithms available—not merely on the number of bits in \\(S\\).

## 3. Why this matters for your ZKP event

Your intended public-key setup is:

\\[ Y=G^S \\]

The prover knows \\(S\\), while the verifier knows \\(Y\\).

The verifier checks the proof using

\\[ G^z\stackrel{?}{=}C\\,Y^e. \\]

The verifier can check this equality without recovering \\(S\\). That's the central idea: verification should be easy, while recovering the secret from the public key should be hard.

However, your event has an additional threat: the attacker can observe internal circuit wires. That changes the security analysis.

| Attacker learns                                      | Can they recover \\(S\\)?                                                                      |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Only \\(G,Y,p\\) in a properly selected group        | Not feasibly, under the DLP assumption                                                         |
| \\(Y\\) and the public proof \\((C,e,z)\\)           | Not from those values alone, assuming a sound Schnorr-style construction and secure parameters |
| The nonce \\(r\\) and response \\(z\\)               | Yes, if \\(e\\) is invertible modulo the subgroup order: \\(S=(z-r)e^{-1}\bmod q\\)            |
| The mask \\(m\\) and masked value \\(V=S+m\bmod q\\) | Yes: \\(S=V-m\bmod q\\)                                                                        |

One correction to keep in mind: use \\(p\\) for the group modulus and \\(q\\) for the subgroup order. The secret and response are computed modulo \\(q\\), while group elements are computed modulo \\(p\\).

So your concern is valid, but the public key itself is not the flaw. The real design question for Operation Aegis is how to preserve the hardness of the discrete logarithm problem while preventing the observable internal wires from revealing the secret through simpler algebraic relationships.


\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\

Yes. Let's construct some actual candidate submissions using your sandbox, with circuit diagrams, component counts, and scores.

One important caveat before we start: these will be valid under a proposed version of Option A, not yet under the original statement. We need to define the observable wires and the pipeline initiation intervals explicitly; otherwise, a score cannot be calculated unambiguously.

I'll use your original gate costs and latencies and the Schnorr-style equations, consistent with the standard construction described in [RFC 8235](https://www.rfc-editor.org/rfc/rfc8235.html).&#x20;

[image](https://www.google.com/s2/favicons?domain=https://www.rfc-editor.org\&sz=32)

RFC Editor

+1



## 1. Assumptions for these example submissions

For the calculations below, let's provisionally adopt these contest rules:

- A `TRNG` or arithmetic unit is non-pipelined: it accepts a new operation only after its stated latency. Multiple copies can operate in parallel.
- A delay of \\(d\\) cycles costs \\(5d\\) gates.
- Each authentication gets independent random values \\(r\\) and \\(m\\).
- A circuit's initiation interval (II) is the minimum number of cycles between consecutive outputs.
- The score is

\\[ \boxed{\text{Score}=\frac{10{,}000}{A\cdot II}} \\]

where \\(A\\) is total gate cost, including delay buffers.

For controlled leakage, let's provisionally designate the following as protected wires: the raw nonce \\(r\\), mask \\(m\\), and the internal response intermediates that could expose the mask or nonce. Public outputs \\(C,e,z\\) and the incoming ID remain observable. The vault's masked output \\(V=S+m\\) can be observable only while \\(m\\) remains protected.

This is an educational hardware security model, not a claim that ordinary delay registers or arithmetic units physically provide side-channel resistance. The final rules need to state which components form the trusted boundary.

We'll compute the response as

\\[ \begin{aligned} V&=S+m\\\ z&=(r+eV)-em\pmod q\\\  &=r+eS\pmod q. \end{aligned} \\]

The order is deliberate: the intermediate sum \\(r+eV\\) must remain protected, and the circuit must not expose \\(em\\). Otherwise, the attacker's wire logs may reveal the mask or nonce.

## 2. Submission A — The minimum-area design

Area optimized

This team uses one copy of every required primitive and accepts a slower output rate.

### Circuit architecture

TRNG × 2

Independent nonce \\(r\\) and mask \\(m\\)

MOD_EXP

400 G · 10 cycles

VAULT

100 G · 1 cycle

HASH → two MOD_MULs

Challenge \\(e\\), then calculate \\(eV\\) and \\(em\\) in parallel

MOD_ADD → MOD_SUB

Compute \\(z=(r+eV)-em\\)

DELAY buffers align the ID, V, m, r and em signals with their corresponding operations.

### Gate-cost calculation

| Components                        | Cost    |
| --------------------------------- | ------- |
| 2 × TRNG                          | 500 G   |
| 1 × MOD_EXP                       | 400 G   |
| 1 × HASH_256                      | 150 G   |
| 1 × VAULT                         | 100 G   |
| 2 × MOD_MUL                       | 200 G   |
| 1 × MOD_ADD                       | 20 G    |
| 1 × MOD_SUB                       | 20 G    |
| Delay buffers, 55 cycles in total | 275 G   |
| Total                             | 1,665 G |

The slowest shared resources are the 10-cycle `MOD_EXP` and the 5-cycle TRNGs. Since the exponentiation unit is used for every request, the initiation interval is 10 cycles.

\\[ \text{Score}\_A=\frac{10{,}000}{1665\cdot10} =\boxed{0.601} \\]

This assumes that the listed delays are physically implemented and counted as described above.

Why a team might choose this: It is straightforward, relatively cheap, and has low architectural complexity. It is a useful baseline rather than a likely winner.

## 3. Submission B — The balanced design

Balanced

This team duplicates the expensive exponentiation unit so it can handle a request every five cycles, matching the throughput of its random-number generators.

### What changes?

## 2×

MOD_EXP

## 2×

TRNG

Each exponentiation unit receives every other request, allowing one result to be initiated every five cycles across the two units. The other components remain unchanged.

| Metric                                | Value     |
| ------------------------------------- | --------- |
| Base component cost, excluding delays | 1,790 G   |
| Delay-buffer cost                     | 275 G     |
| Total gate cost                       | 2,065 G   |
| Initiation interval                   | 5 cycles  |
| Output latency                        | 22 cycles |
| Score                                 | 0.969     |

\\[ \text{Score}\_B=\frac{10{,}000}{2065\cdot5} =\boxed{0.969} \\]

This is around 61% higher than Submission A's score. The extra 400 gates for a second exponentiation unit are worthwhile because the initiation interval falls from 10 to 5 cycles.

## 4. Submission C — The throughput-optimized design

Highest throughput of these examples

This team replicates hardware aggressively to sustain one new authentication per cycle. The primitive latencies have not changed; the design simply has enough copies of each non-pipelined unit to accept requests continuously.

### Parallel hardware allocation

# 10

TRNGs

5 for nonce streams and 5 for mask streams

# 10

MOD_EXP

One available for each cycle's incoming request

# 3

HASH_256

Each takes 3 cycles

# 4

MOD_MUL

Two parallel multiplication streams, each with 2 units

Other components

1 VAULT, 1 MOD_ADD, 1 MOD_SUB, and the same 55 cycles of delay buffers

## 440 G

### Gate-cost calculation

| Components                | Cost    |
| ------------------------- | ------- |
| 10 × TRNG                 | 2,500 G |
| 10 × MOD_EXP              | 4,000 G |
| 3 × HASH_256              | 450 G   |
| 4 × MOD_MUL               | 400 G   |
| VAULT + MOD_ADD + MOD_SUB | 140 G   |
| Delay buffers             | 275 G   |
| Total                     | 7,765 G |

Because each non-pipelined operation has enough replicas, the initiation interval is one cycle.

\\[ \text{Score}\_C=\frac{10{,}000}{7765\cdot1} =\boxed{1.288} \\]

The total journey still takes about 22 cycles, but once the pipeline is full, the circuit produces a result every cycle.

That distinction is crucial: latency is not the same as throughput.

## 5. Comparing the three submissions

Illustrative competition scores

Scores under the proposed non-pipelined primitive model and initiation-interval scoring formula.

00.350.71.051.4A · AreaB · BalancedC · Throughput

| Design           | Area    | II | Score |
| ---------------- | ------- | -- | ----- |
| A — Minimum area | 1,665 G | 10 | 0.601 |
| B — Balanced     | 2,065 G | 5  | 0.969 |
| C — Throughput   | 7,765 G | 1  | 1.288 |

These are illustrative, not certified optima. The scores depend on the proposed timing and resource-sharing assumptions, and the security validity depends on the final controlled-leakage policy.

## 6. What this tells us about the event

The three designs already demonstrate a useful trade-off: spending more gates can improve throughput, but the score does not improve linearly with the number of components.

There are two important things to resolve before using these as official examples:

1. The scoring formula must use II, not latency to the first output. Otherwise, the throughput-optimized circuit's advantage is not represented correctly.
2. The security audit must operate on a precisely defined set of observable wires. In particular, it must not expose \\(r\\), \\(m\\), \\(em\\), or the partial sum \\(r+eV\\) in the proposed architecture.

I would use Submission A as the starter example, Submission B as an intermediate reference, and keep Submission C as a private benchmark for the organizers. That gives participants a meaningful baseline without immediately revealing the most aggressive architecture.

The next step should be to formalize the exact protected-wire rules and the resource initiation intervals. Once those are fixed, we can test whether there are better designs than Submission C—and whether the challenge has enough room for genuinely different optimal solutions.

\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\


um, wait. i didnt get exactly what are the values exposed in those submissions. like what were public from before, what our design exposed and how is it still safe. proper step wise


\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\\

Let's go slowly, because this is the most important part of designing Operation Aegis. We need to distinguish what the protocol intentionally publishes, what the circuit physically computes, what the attacker can observe, and why the secret remains safe.

First, a correction to my previous answer: I described the submissions as secure under controlled leakage, but I hadn't fully specified the trusted boundary or proved that every intermediate wire was safe. So those were architectural sketches, not yet verified secure submissions.

## 1. What is public before we design the circuit?

Your original problem defines three outputs for each authentication:

\\[ C=G^r,\qquad e=H(C\parallel ID),\qquad z=r+eS\pmod q. \\]

In a Schnorr-style protocol, the public key is

\\[ Y=G^S. \\]

Let's classify the values.

| Value                    | Meaning                 | Public or secret?                              |
| ------------------------ | ----------------------- | ---------------------------------------------- |
| \\(G,q\\)                | Public group parameters | Public                                         |
| \\(ID\\)                 | User identifier         | Public in this model                           |
| \\(Y=G^S\\)              | Public key              | Public                                         |
| \\(C=G^r\\)              | Commitment              | Public                                         |
| \\(e=H(C\parallel ID)\\) | Challenge               | Public                                         |
| \\(z=r+eS\bmod q\\)      | Response                | Public                                         |
| \\(S\\)                  | Master secret           | Secret                                         |
| \\(r\\)                  | Random nonce            | Must remain secret during computation          |
| \\(m\\)                  | Random masking value    | Must remain protected under our proposed model |

Notice something subtle: the response \\(z\\) is public even though it depends on \\(S\\). That is normal. Security does not mean that no value may depend on the secret; it means that the published values should not let an attacker feasibly recover it.

The attacker is allowed to know \\(Y,C,e,z\\). They should not need to know \\(S\\) to verify the proof.

## 2. What does our circuit add?

The circuit introduces a mask \\(m\\) to avoid directly using \\(S\\) in the response arithmetic.

Instead of computing

\\[ z=r+eS, \\]

it computes

\\[ V=S+m\pmod q \\]

and then uses

\\[ \begin{aligned} z&=(r+eV)-em\pmod q\\\  &=r+e(S+m)-em\pmod q\\\  &=r+eS\pmod q. \end{aligned} \\]

The final answer is mathematically correct. But security depends on which intermediate values the attacker sees.

Here is the proposed circuit's logical data flow:

VAULT

\\(V=S+m\pmod q\\)

\\(eV\\)

MOD_MUL

\\(em\\)

MOD_MUL

\\(t=r+eV\pmod q\\)

MOD_ADD

\\(z=t-em\pmod q\\)

MOD_SUB

The key distinction is that \\(V\\) is the masked secret, while \\(t\\) and \\(em\\) are intermediate values that can collectively undo that masking.

## 3. Step-by-step: what does the attacker see?

Let's use the same small illustrative example as before, modulo \\(101\\):

\\[ S=17,\quad m=8,\quad r=12,\quad e=3. \\]

These tiny values are for demonstrating the algebra only, not for real cryptographic security.

### Step 1 — The vault masks the secret

\\[ V=S+m=17+8=25\pmod{101}. \\]

The attacker sees \\(V=25\\).

The attacker does not see \\(S=17\\) or \\(m=8\\). If \\(m\\) is sampled uniformly and independently modulo \\(q\\), observing \\(V\\) alone reveals no information about \\(S\\).

### Step 2 — The circuit computes \\(eV\\)

\\[ eV=3(25)=75\pmod{101}. \\]

This value is not independently revealing if \\(e\\) and \\(V\\) are already public. But it must be treated carefully in combination with other intermediate values.

### Step 3 — The circuit computes \\(em\\)

\\[ em=3(8)=24\pmod{101}. \\]

If the attacker sees \\(em\\), they can recover \\(m\\) because \\(e=3\\) is invertible modulo \\(101\\).

Specifically, \\(3^{-1}=34\bmod101\\), so

\\[ m=24(34)\bmod101=8. \\]

Once they know \\(m\\), they recover \\(S=V-m=25-8=17\\).

### Step 4 — The circuit adds the nonce

\\[ t=r+eV=12+75=87\pmod{101}. \\]

This is another dangerous intermediate. If the attacker sees both \\(t\\) and the public response \\(z\\), then they can calculate

\\[ em=t-z\pmod{101}. \\]

So hiding \\(em\\) directly is not enough if \\(t\\) is observable.

### Step 5 — The circuit produces the response

\\[ z=t-em=87-24=63\pmod{101}. \\]

The response \\(z=63\\) is intentionally public. It is a valid Schnorr-style response, and the verifier can use it without knowing \\(S\\).

## 4. What should the final controlled-leakage policy say?

For this architecture, I'd define the circuit's observability rules as follows.

| Signal                            | Attacker sees it?                                  | Reason                                      |
| --------------------------------- | -------------------------------------------------- | ------------------------------------------- |
| \\(G,q,ID,Y\\)                    | Yes                                                | Public parameters and identity              |
| \\(C,e,z\\)                       | Yes                                                | Required protocol outputs                   |
| \\(V=S+m\\)                       | Yes, if \\(m\\) is independently uniform and fresh | The mask hides the secret                   |
| \\(m,r\\)                         | No                                                 | Revealing either can expose \\(S\\)         |
| \\(em\\)                          | No                                                 | Reveals the mask when \\(e\\) is invertible |
| \\(t=r+eV\\)                      | No                                                 | Combined with \\(z\\), reveals \\(em\\)     |
| \\(S\\) and any direct copy of it | No                                                 | Master secret must remain protected         |

There is an important distinction here: these rules do not mean that the hardware magically makes intermediate values secret. They mean the contest's threat model explicitly trusts the protected region not to expose those signals. In a real physical design, this would require an actual hardware security mechanism and a more detailed leakage analysis.

Also, reusing a mask is not automatically a demonstrated attack in this model. If you want mask reuse to be a trap, you must specify an observable relationship that actually permits recovery; otherwise, the security audit should not reject reuse solely by assumption.

## 5. Why are the public outputs still safe?

The attacker can observe

\\[ Y=G^S,\qquad C=G^r,\qquad e,\qquad z=r+eS. \\]

The public key \\(Y\\) is protected by the hardness of the discrete logarithm problem. The public response is designed so that, without recovering the nonce \\(r\\) or solving the underlying cryptographic problem, it does not directly reveal \\(S\\).

That is the intended security argument for a properly parameterized Schnorr-style protocol. It is separate from the masking argument, which protects the implementation's internal computations.

The core lesson for your event: public outputs can depend on the secret and still be safe. The circuit fails when its combination of observable internal values gives the attacker an easier way to recover the secret than solving the underlying cryptographic problem.

