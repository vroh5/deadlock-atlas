# Domain Glossary

Canonical domain terms for Deadlock Atlas's counter-buy system. Use these exact terms across specs, tickets, types, and UI copy.

- **Counter Sheet**: The single curated dataset (bundled default plus user-editable local copy) defining heroes, enemy threats, counter items, stage placements, problem categories, and guidance notes.
- **Usual Counter**: Hero-agnostic counter recommendations shown when browsing out-of-match with no Player Hero selected.
- **Player Hero**: The hero the user is playing ("You're playing"). Auto-populated from live match state while in a match; otherwise unset until manually chosen by the user.
- **Build Focus**: The user's chosen damage/item orientation (`Weapon`, `Spirit`, or `Hybrid`) used to highlight counter items they can apply reliably without hiding universal defensive buys.
- **Enemy Team**: Up to six opposing heroes selected manually or populated from a live match. Selecting one enemy opens the single-enemy Matchup Breakdown; selecting two to six opens the Shared Team Counters view.
- **Match Stage**: Game phase bucket for timing counter purchases: `Lane` (`0-10 min`), `Mid` (`10-20 min`), and `Late` (`20+ min`).
- **Problem Category**: Situational threat or category filter (for example Healing, Debuffs & CC, Gunners, Casters, Movement) used to narrow counter recommendations to the threat costing fights.
- **Coverage**: The count of selected enemies on the Enemy Team that an item counters (for example `3/5`).
- **Team Counter**: An item ranked in the shared `Best vs this team` view by descending Coverage, then ascending average priority across countered enemies, then selection/sheet order.
- **By Enemy**: The per-enemy counter list showing top counter picks for each individual enemy, ordered and highlighted so items with higher team Coverage appear first below that enemy.
- **Matchup Breakdown**: The single-enemy view showing `Buy First` priority picks, hero threat breakdowns, `Lane`/`Mid`/`Late` stage buckets, and `When to buy` / `How to use` guidance.
- **Buy First**: Up to three high-impact opening counter buys highlighted for a single-enemy Matchup Breakdown.
- **Alt Pick**: A situational or secondary backup counter option inside a Match Stage bucket (marked `Alt`).
- **Community Build**: Existing hero build data (`Top community builds`, `Skill order`, and `Best items`) fetched from analytics; strictly separate from counter-buy recommendations and never modified by them.
