# Devlog (spoilers!)

## v0.1.0 — 2026-12-13 — Foundation
- Researched best practices (docs/research.md). Stack: TS + Vite + Canvas 2D, GitHub Pages.
- Built the realm of Hollowmarch: walled town (Trading Post, Forge, Hearth, Workbench, General Goods, Realm Board),
  four concentric zones (Greenwood 1-14, Mirefen 13-28, Ashen Reach 27-44, Frostmourn 43-62).
- Skills: Combat, Logging, Mining, Fishing, Smithing, Cooking, Woodcraft. XP curve in data/skills.ts.
- Loot: 6 rarities, 16 affix stats, item level, bad-luck protection (pity), crafted gear can roll rarities too.
- Simulated adventurers: personalities, login sessions tied to the player's real time-of-day, task choice, real
  pathing, gathering competition, fighting, crafting, belief-based trading, gear upgrades from listings, chat
  driven by events, newcomers join and veterans quit (wealth sink).
- Economy: order book + gear listings, taxes, vendor floor/food ceiling, wealth-proportional upkeep, ledger.
- Rifts: periodic world boss near the player's zone, contribution-based rewards.
- Offline: coarse `catchUp()` sim + "welcome back" report.
- Known issues: tier-1 raw materials trade near the vendor floor (oversupplied); vendor floor is the biggest faucet.
