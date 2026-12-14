# Roadmap (spoilers!)

Pick from the top. Keep slices small. Check items off and add new ideas at the bottom of the right section.

## Next up (high value)
- [ ] **Town Contracts board**: NPC requests for low-tier materials/gear with gold+XP rewards (adds demand for T1 goods,
      gives new players income; agents also fulfil contracts → contracts visibly get taken).
- [ ] **Sound**: tiny WebAudio synth sfx (hit, level up, loot drop by rarity, rift open). Setting toggle exists.
- [ ] **Agent parties**: agents group up (2–4) for rifts and harder zones; visible party chat; can invite the player.
- [ ] **Agent profiles**: click an adventurer (world or Realm list) → inspect gear, levels, recent deeds; whisper.
- [ ] **Death/repair sink**: gear durability or repair costs (wealth-proportional sink also for the player).
- [ ] **Version notice**: on new version, a cryptic in-world message ("A new age dawns…") — no patch notes.

- [ ] Vault QoL: crafting stations pull missing inputs from the Vault; per-tab names; drag & drop between grids.

## Content
- [ ] More abilities, chosen through a small talent/attunement system (weapon-type specific techniques).
- [ ] Elite monsters (affixed champions with extra loot) roaming each zone.
- [ ] Dungeons: instanced procedural floors under the realm; endless depth with scaling (the vertical endgame).
- [ ] New skills: Herbalism + Alchemy (potions/buffs), Enchanting (reroll affixes with Rift Embers / essences),
      Runecraft? Farming/housing (Stardew-ish plot outside town)?
- [ ] Item sets and unique legendaries with special powers.
- [ ] Zone 5+ beyond the frost (new tier 5 materials) — only after the systems above.
- [ ] World bosses on a schedule; seasonal events that change the realm.

## Simulation / MMO feel
- [ ] Guilds: agents form guilds with tags, guild chat, guild leaderboards; the player can join/found one.
- [ ] Agents with long-term goals and memory (e.g., "saving for X", rivalries, friendships with the player).
- [ ] Realm news feed (weekly recap: richest, top killers, market crashes).
- [ ] Agents that specialize over time and change personality (gatherer → merchant).
- [ ] Market manipulation by merchant agents (cornering a material) and player-visible consequences.
- [ ] Low-tier demand: new agents keep arriving and buy starter goods; tune T1 prices.

## Economy health
- [ ] Track money supply over time (ledger snapshots) and show charts in Realm › Economy.
- [ ] Economy balance test: over 30 simulated days, gold supply growth stays bounded, no price NaN/0, every material
      trades.
- [ ] Revisit vendor floor faucet (largest faucet in v0.1).

## Quality / tech
- [ ] Mobile/touch support (tap to move, responsive panels).
- [ ] Performance: spatial hash for monsters/agents if counts grow.
- [ ] Old-save fixture test once SAVE_VERSION is bumped the first time.

## Done
- [x] v0.2 — Vault (town stash): 40-slot chambers, up to 5, unlocked with gold (sink: ledger `vault`).
- [x] v0.1 — world, town, 7 skills, combat with 4 techniques, loot with affixes/rarities, crafting, order-book market,
      gear listings, ~60–90 simulated adventurers with sessions/chat/trading, rifts, goals, offline catch-up,
      save/export.
