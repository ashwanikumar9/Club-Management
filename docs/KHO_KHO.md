# Kho-kho in Khelfolio

How the sport is scored, which rulebook each number comes from, and what the app does about the
places where the two current rulebooks disagree.

This is the document to read before changing anything under `src/lib/khokho/`.

## Why kho-kho was added before cricket or anything else

Kho-kho appears in every multi-sport games programme this app is aimed at — Bihar's first State
Games, Khelo India Youth Games, the National Games, Gujarat's Khel Mahakumbh — and in none of them
could a named scoring provider be found for it, or for any other team sport at those events. See
`docs/INDIAN_GAMES_LANDSCAPE.md` for that research. It is also structurally a cousin of kabaddi
(turns, a chasing side, a defending side, a clock that stops constantly), so much of the engine's
shape carried over.

## Two rulebooks, both current

This is the single most important thing about scoring kho-kho, and the reason the rules editor is
the first thing on the new-match screen.

| | KKFI / International Kho Kho Federation | Ultimate Kho Kho (season 2 onwards) |
|---|---|---|
| Where it is played | District, state, school, national and Asian championships | The professional league |
| Innings | 2 | 2 |
| Turns | 2 per innings — each side chases once | 2 per innings |
| Turn length | 9 min (7 min sub-junior) | 7 min |
| On the field | 9 a side, from a squad of 12 | 9 a side |
| Runners entering | Batches of 3 | Batches of 3 |
| Points per out | 1 | 2 |
| Pole dive / sky dive | Scored as an ordinary out | Scored as an ordinary out |
| Defending side scores | Nothing for surviving | Dream Run: 1 point after 3 min on the field, then 1 per further 30 sec |
| Declaring a turn early | First innings only once more than 9 points ahead in that turn; freely afterwards | Not restricted |
| A tie | One more innings — a turn each way | Match points are shared |

A scorer who picks the wrong one of these does not get a slightly odd scoreboard. They get a result
that is wrong by a factor of two. So both are shipped as presets marked *official*, each says in one
line which game it is, and the championship rules are the default because that is the rulebook on
the table at the events this app is used at.

The league's season 1 scored dives higher than ordinary tags (3 for a pole dive or sky dive, 2 for a
running touch). It unified them in season 2 deliberately, for fan comprehension. Season 1 is not
offered as a preset because it is a retired rule set, but `poleDiveBonus` and `skyDiveBonus` exist
so anyone who wants it can have it.

## What the app asks the scorer, and what it works out

One runner out is one entry. The screen asks only what the scorer saw:

- a runner is out, and **how** — running touch, pole dive, sky dive, out of bounds, self out
- optionally **who** chased and **who** was caught
- a Dream Run, when the app says one is owed

Everything else is derived from the log, not stored:

- **which side is chasing** — from the turn number and the toss. Turn 1 goes to whoever won the
  toss, and they chase again in every odd turn, so each innings gives both sides one turn at each
  job.
- **which batch is on the field, and how many of it are left** — from how many runners have gone out
  in this turn.
- **an all out** — the ninth out of a turn. Under KKFI rules the runners come straight back in the
  same order and chasing continues, so an all out resets the field rather than ending anything. The
  batch number keeps counting upwards (batch 4, 5, …) rather than wrapping back to 1, because a
  running count is unambiguous and a wrapping position is not.
- **whether the turn can be declared** — from the innings and the chasing side's points in that
  turn.
- **how long the batch on the field has survived** — from the turn clock and the recorded time of
  the out that ended the previous batch.

## The Dream Run is suggested, never awarded automatically

The app works out whether one is owed; the scorer's tap is what awards it.

This is the same split as kabaddi's bonus point, and for the same reason. The arithmetic is something
the app can do. Whether the batch *genuinely* survived — through a paused clock, a disputed
substitution, an official's intervention — is a judgement only the person watching can make. An
automatic award would also be a score the scorer cannot undo without undoing the clock.

So the score never depends on the clock. `atMs` on an out and `survivedMs` on a Dream Run are
readings kept for the prompt and the commentary; removing them would change what the scorer is shown
and not a single point.

## The clock

A log of start and pause stamps, with elapsed time worked out from them whenever it is shown — not a
countdown held in the browser. Two scorers on two phones, a page reloaded mid-turn, an app asleep in
a pocket: all have to agree, and they only do if the number is derived.

This matters more in kho-kho than anywhere else in the app, because the clock is part of the
scoring. A clock left running through a stoppage does not merely look wrong under league rules — it
hands the defending side points nobody earned. Which is why **the number itself is the pause
button**: the scorer's attention is on the field, and the thing they are already looking at is the
thing they can hit.

Each turn keeps its own stamps, so a turn's time never needs the previous turn subtracted.

## Player figures, and a deliberate omission

Kabaddi has Super 10s and High 5s: real, named, universally quoted milestones, so the app counts
them. **Kho-kho has no published equivalent** — neither KKFI nor the league publishes a threshold
with a name attached. What the league does publish, every match, is an Attacker of the Match and a
Defender of the Match.

So that is what the app produces: "best chase figures in this match" and "best Dream Run figures in
this match". Inventing a "Super 5" and printing it on a player's card would look authoritative and
mean nothing, which is worse than having no badge at all.

Two credit rules keep the figures honest:

- **A runner who stepped out or gave themselves up scores for the chasing team and for no chaser.**
  No chaser made it happen, and a chaser's card that counts runners who ran off the field themselves
  is a lie about how good they are. Those points are reported as the team's, so the figures still add
  up. Tested.
- **A Dream Run is earned by the batch, so every named runner is credited with the whole award.**
  There is nothing to split — unlike kabaddi's shared tackle, the batch is the unit that earns it. So
  the per-player Dream Run figures deliberately do **not** sum to the team's total, and the team
  total is reported separately rather than derived from them. Also tested.

## A tie

KKFI separates a tie by playing one more innings — a turn each way — not by a count-back. The app
offers "add an extra innings", which raises `rules.innings` by one. That is a rules change rather
than a special state, so the extra innings is scored by exactly the same engine, counts in exactly
the same totals, and needs no code of its own.

Shortening a match below the turn being played is refused rather than silently rewinding play.

## Where it plugs into the rest of the app

Kho-kho has its own collection (`khokho`), document type and engine, exactly as kabaddi does: a
turn-by-turn log of runners put out is a third document shape, and mixing it into `matches` would
make every reader discriminate before it could trust what it had.

It rejoins the rest of the app at one point — `src/lib/ledger/khokho-projection.ts`, which projects a
closed match into the same `LedgerRows` as a badminton match. Career records, the level-split player
card, search, CSV export and the read model all consume `LedgerRows`, so nothing downstream has to
know kho-kho exists.

Three mappings are worth knowing:

- `setsWon` is 1 for the winner and 0 otherwise, so a "sets" column reads as "matches won".
- `pointsFor` is the match score.
- `setIndex` carries the **turn**, zero-based. A turn is the closest thing kho-kho has to a set, and
  it is the division a reader actually needs: "34–30" says nothing until you know one side took
  twenty of it in a single turn.

Dream Runs project as point rows too. They are the only way the defending side scores, so dropping
them would make every defensive record in the app read as zero.

## Files

| File | What it does |
|---|---|
| `src/lib/khokho/types.ts` | The document, the events, the rules |
| `src/lib/khokho/rules.ts` | Both rulebooks as presets, plus the Dream Run arithmetic |
| `src/lib/khokho/clock.ts` | The turn clock, derived from stamps |
| `src/lib/khokho/engine.ts` | Replays the log into a score and a turn structure |
| `src/lib/khokho/mutations.ts` | Recording a match; pure functions over the document |
| `src/lib/khokho/commentary.ts` | The feed, in the sport's own words |
| `src/lib/khokho/stats.ts` | Per-player match figures |
| `src/lib/ledger/khokho-projection.ts` | Into `LedgerRows`, where the rest of the app meets it |
| `src/lib/ledger/khokho-career.ts` | Career figures for a player card |
| `src/components/khokho/RulesEditor.tsx` | Presets first, every number editable |
| `src/components/cards/KhoKhoCard.tsx` | The kho-kho panel on a player card |
| `src/app/khokho/**` | New match, scorer, public view |
| `spec/khokho/*.spec.ts` | Engine, clock, mutations, stats, commentary, tournament |
| `e2e/khokho.spec.ts` | The whole journey through the real UI |

## Sources

The numeric rules above come from the KKFI rulebook as published through Khelo India, the Kho Kho
Federation of India's own rules pages, Ultimate Kho Kho's published FAQ and rules for season 2, and
contemporaneous match reports of the 2025 Kho Kho World Cup and the National Kho Kho Championship.
Where sources disagreed — the dive values, and whether the declaration rule counts points in the
turn or a lead — the app takes the reading the rulebook text supports, makes it a rule rather than a
constant, and says so in a comment at the point of the decision.
