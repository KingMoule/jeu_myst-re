# Recherche : bonnes pratiques pour un jeu navigateur sans fin avec MMO simulé

> Document de référence pour les agents de développement. Stack : TypeScript + Vite + Canvas 2D, hébergement statique GitHub Pages, sauvegarde localStorage.
> Genre : loot ARPG (Diablo/PoE) + skilling idle (OSRS/Melvor) + survie/craft + économie/colonie légère + faux joueurs IA.
> Convention : chaque point est sourcé par une URL inline. **[CG]** = connaissance générale du métier, non sourcée ici. Rédigé en décembre 2026.

---

## 1. Boucle de jeu et progression

### 1.1 Les trois boucles imbriquées [CG]
- **Moment à moment (5–30 s)** : frapper un monstre, récolter un nœud, ramasser un objet. Il faut un retour immédiat : chiffres de dégâts, son ou flash, barre d'XP qui bouge.
- **Session (5–60 min)** : un objectif atteignable par session, par exemple « monter Minage 30 », « crafter l'épée runique » ou « vider le donjon 3 ». Afficher en permanence le **prochain jalon** et la distance qui reste.
- **Long terme (semaines/mois)** : collection (journal d'objets), maîtrise des compétences, prestige, saisons, réputation auprès des faux joueurs.
- Règle : chaque boucle courte doit **alimenter** la boucle supérieure. Un minerai miné sert au craft, le craft fait progresser l'équipement, l'équipement débloque une nouvelle zone, et la nouvelle zone apporte de nouveaux minerais.

### 1.2 Rythme des déblocages [CG]
- Front-loader les déblocages : un nouveau système toutes les 2 à 5 minutes au début, puis toutes les 30 à 60 minutes, puis tous les jours.
- N'introduire **qu'un seul système à la fois**, avec un tutoriel contextuel d'une ligne, pas de pavé de texte.
- Garder des « fenêtres de curiosité » : montrer les zones et recettes verrouillées en grisé avec leur condition (« Requiert Forge 40 »). Le joueur voit où il va.
- La courbe de difficulté doit être « en dents de scie » : un pic de difficulté, une nouvelle récompense, puis un plateau confortable. Une pente lisse ne donne aucun moment fort.

### 1.3 Jeu « sans fin » : progression verticale et horizontale
- **Verticale** : des chiffres qui montent (niveaux, stats, tiers d'objets). C'est puissant mais ça mène à l'inflation de puissance. **[CG]**
- **Horizontale** : nouvelles options sans gain brut (builds, compétences alternatives, cosmétiques, collections, succès, zones parallèles). C'est elle qui fait durer un jeu sans fin. **[CG]**
- **Prestige / ascension** : une réinitialisation volontaire contre des bonus permanents. Choisir *quand* réinitialiser devient en soi une décision stratégique ([Wikipedia — Incremental game](https://en.wikipedia.org/wiki/Incremental_game)).
  - Chaque couche de prestige a sa propre monnaie. Le choix de ce qui survit à la réinitialisation définit le ressenti de la couche ([Simple Idle Forge — Prestige](https://livingfailure93.github.io/Simple-IDLE-Forge-Docs/prestige-forge.html)).
  - Des jalons de réinitialisation (garder certaines améliorations, automatiser une ressource) adoucissent la perte ([TV Tropes — Prestige Tree](https://tvtropes.org/pmwiki/pmwiki.php/VideoGame/PrestigeTree)).
  - Piège connu : en fin de partie, la monnaie de prestige rentre plus vite qu'elle ne peut être dépensée, et le joueur reste coincé dans une boucle de réinitialisations ([itch.io — discussion](https://itch.io/post/2372267)).
  - Analyse mathématique détaillée : [The Math of Idle Games, Part III](https://gamedeveloper.com/design/the-math-of-idle-games-part-iii).
- **Contenu saisonnier** (modèle des ligues PoE ou des saisons Diablo) **[CG]** : un « monde frais » optionnel avec un modificateur de règles, une économie séparée et une récompense cosmétique ou de collection qui revient ensuite dans le monde permanent. Pour nous, une saison peut se limiter à un événement simulé, par exemple « invasion », « ruée vers l'or » ou « peste ». C'est peu coûteux à produire par incréments.

### 1.4 Éviter l'inflation de puissance et l'épuisement [CG]
- Garder la puissance **bornée par des paliers** : des stats normalisées par tier de zone et des multiplicateurs additifs dans une même catégorie (multiplicatifs seulement entre catégories). Sinon les dégâts deviennent exponentiels.
- Prévoir des **soft caps** (rendements décroissants) sur la vitesse d'attaque, la chance de loot, etc.
- Ajouter du contenu « à côté » plutôt qu'« au-dessus » dès que possible.
- Pour éviter l'épuisement : pas de corvée obligatoire, sessions courtes viables et progression hors ligne qui empêche le joueur de se sentir « en retard ».

### 1.5 Rétention sans dark patterns [CG]
- À faire : objectifs visibles, journal de collection, succès, défis quotidiens **optionnels et rattrapables** (accumulables sur plusieurs jours), récapitulatif « pendant ton absence ».
- À ne pas faire : séries punitives (perte de récompense si on rate un jour), FOMO à durée limitée sans rattrapage, notifications culpabilisantes, minuteurs artificiels qui ne servent qu'à frustrer.
- Un plafond hors ligne de 24 h est souvent présenté comme une incitation à la connexion quotidienne ([Vespera guide](https://www.xmodhub.com/info/guides/vespera-walkthrough/)). Les avis des joueurs sont partagés : certains trouvent 24 h trop, d'autres le défendent faute de pouvoir jouer tous les jours ([itch.io](https://itch.io/post/5406541)). Recommandation : un plafond généreux (12 à 24 h), sans pénalité au-delà.

---

## 2. Loot et itemisation

### 2.1 Tiers de rareté (modèle ARPG)
- Normal → Magique → Rare → Unique/Légendaire (→ Set/Mythique en option).
- Dans PoE, un objet magique a au plus 1 préfixe et 1 suffixe, et un rare au plus 6 modificateurs, 3 préfixes et 3 suffixes ([poe2wiki — Rare](https://www.poe2wiki.net/wiki/Rare), [poe2wiki — Magic](https://poe2wiki.net/wiki/Magic)).
- Certains mods sont toujours des préfixes, d'autres toujours des suffixes. Les résistances sont plutôt des suffixes, ce qui crée une tension de choix ([Mobalytics — Item modifiers](https://mobalytics.gg/poe-2/guides/item-modifiers)).
- Le **niveau d'objet (ilvl)** borne les tiers de mods possibles : un mod n'apparaît que si ilvl ≥ niveau du mod ([PoE Wiki — Affix](https://www.poewiki.net/wiki/Affix), [poe2wiki — Tier](https://www.poe2wiki.net/wiki/Tier)).

### 2.2 Système d'affixes recommandé (synthèse) [CG]
- Une table de données `AffixDef { id, slot: 'prefix'|'suffix', group, tiers: [{ minIlvl, weight, min, max }], tags }`.
- Un **groupe** exclusif empêche d'avoir deux mods du même type sur un objet.
- Le tirage se fait par poids, filtré par ilvl, par type d'objet (tags) et par groupes déjà présents.
- Stocker sur l'objet uniquement `{ baseId, ilvl, rarity, affixes: [{ id, tier, roll }] , seed }`. Les valeurs finales sont recalculées depuis les définitions. Les sauvegardes restent ainsi compactes, et un rééquilibrage se répercute automatiquement si c'est voulu.
- Prévoir des IDs stables (chaînes) et ne jamais réutiliser un ID supprimé. Voir les [modificateurs legacy de PoE](https://www.poewiki.net/wiki/Legacy_modifier) : des objets anciens conservent des mods qui ne tombent plus.

### 2.3 Farming ciblé contre hasard
- Diablo 3 « Loot 2.0 » : **moins de drops, mais meilleurs**, avec « Smart Drop » qui oriente les stats vers la classe du joueur ([Diablo Wiki — Loot 2.0](https://diablo.fandom.com/wiki/Loot_2.0), [PC Gamer](https://pcgamer.com/diablo-3-reaper-of-souls-loot-system-designed-to-cut-the-legs-out-from-the-auction-house)).
- Le smart loot a aussi été conçu pour réduire la dépendance à l'hôtel des ventes ([PC Gamer](https://pcgamer.com/diablo-3-reaper-of-souls-loot-system-designed-to-cut-the-legs-out-from-the-auction-house)). Pour nous, garder un équilibre : le marché simulé doit rester utile, donc **pas** de smart loot à 100 %.
- Le ciblage passe par des tables de loot spécifiques par zone ou boss, des cartes et clés à modificateurs, et des monnaies de craft qui ciblent un type de mod. **[CG]**
- Règle : chaque objet rare de valeur doit avoir **au moins une source ciblable** (un boss, une recette, un vendeur de faux joueur).

### 2.4 Protection contre la malchance
- Un tirage indépendant est sans mémoire : un kill de plus ne garantit aucun progrès ([OSRS Wiki — Bad luck mitigation](https://oldschool.runescape.wiki/w/Bad_luck_mitigation)).
- **Pity dur** : drop garanti après N essais. **Pity doux** : la probabilité augmente à chaque échec ([OSRS Wiki](https://oldschool.runescape.wiki/w/Pity_drop), [Plarium — Pity System](https://plarium.com/en/glossary/pity-system/)).
- **Anti-doublon** : compléter un set avant de pouvoir tirer des doublons ([OSRS Wiki](https://oldschool.runescape.wiki/w/Bad_luck_mitigation)).
- Implémentation **[CG]** : un compteur `pity[tableId]` en sauvegarde, avec `p_effective = p_base * (1 + k * echecs)` plafonné, remis à zéro au drop. Rendre la mécanique **visible**, par exemple « Chance accrue (+35 %) ».

### 2.5 Puits d'objets (sinks) [CG] + [Ludgate](https://gamedeveloper.com/design/the-f-words-of-mmos-faucets)
- Démontage (salvage) en matériaux, avec perte de valeur nette.
- Réparation et usure de l'équipement, consommables.
- Craft qui **détruit** les entrées (y compris en cas d'échec). Les échecs de craft qui brûlent des matériaux sont un sink dur ([Medium — Designing Game Economies](https://medium.com/@msahinn21/designing-game-economies-inflation-resource-management-and-balance-fa1e6c894670)).
- Taxes de mise en vente sur le marché simulé, frais de téléportation et de stockage.
- Risque : mort ou perte partielle en zone dangereuse. Les sandbox modernes rendent la richesse « périssable » par le risque ([TenTonHammer](https://www.tentonhammer.com/articles/how-virtual-economies-handle-inflation-in-modern-sandbox-mmos)).
- Sinks volontaires : cosmétiques, sacrifices de collection, offrandes de prestige.

### 2.6 Craft qui interagit avec le loot [CG]
- Monnaies d'orbes à la PoE : relancer, ajouter un mod, verrouiller un mod, augmenter le tier. Elles transforment chaque drop en matière première potentielle.
- Démontage → essences → craft ciblé : la boucle « loot inutile → progrès » supprime la frustration des drops ratés.
- Les recettes de skilling produisent des **bases** (lingot → arme blanche), le loot fournit des **modificateurs** (gemmes et runes de monstres). Les deux piliers du jeu restent ainsi couplés.

---

## 3. Skilling et design idle

### 3.1 Courbes d'XP
- **OSRS** : l'XP totale double environ tous les 7 niveaux (au-delà des 20 premiers). Le niveau 99 demande 13 034 431 XP, et le niveau 92 en est la moitié (6 517 253) ([OSRS Wiki — Experience](https://oldschool.runescape.wiki/w/Experience), [osrstools XP table](https://www.osrstools.net/tools/xp-table)).
- Formule **[CG, à vérifier sur le wiki]** : `XP(L) = floor( (1/4) * Σ_{x=1}^{L-1} floor(x + 300 * 2^(x/7)) )`.
- Le maximum est de 200M d'XP par compétence ([OSRS Wiki](https://oldschool.runescape.wiki/w/Experience)). Une XP au-delà du niveau max utile reste un objectif horizontal (classements).
- **Idle / incrémental** : coût exponentiel et production linéaire ou polynomiale, avec `cost_next = cost_base * rate^owned` et un `rate` typique entre 1,07 et 1,15 ([The Math of Idle Games, Part I](https://gamedeveloper.com/design/the-math-of-idle-games-part-i), [Kongregate blog](https://blog.kongregate.com/quest-for-progress-the-math-of-idle-games)). Tableurs de modélisation : http://kon.gg/idle-math-spreadsheets (cité dans le billet Kongregate).
- Retour d'expérience : régler l'**exposant** plutôt que chaque coût à la main donne un rythme plus régulier ([Idle Idol balancing](https://gamedeveloper.com/design/balancing-tips-how-we-managed-math-on-idle-idol)).
- Recommandation **[CG]** : une courbe unique paramétrée (`base`, `growth`) partagée par toutes les compétences, et des « temps-cibles » par niveau (niveau 10 ≈ 10 min, 50 ≈ 10 h, 99 ≈ 200 h). Vérifier ces temps par un test automatisé (§6).

### 3.2 Progression hors ligne [CG]
- Stocker `lastSeenAt` (horodatage réel) dans la sauvegarde. Au chargement, `elapsed = min(now - lastSeenAt, OFFLINE_CAP)`.
- Simuler **analytiquement** quand c'est possible (taux × durée) plutôt que tick par tick. Si l'état est trop complexe, utiliser des « macro-ticks » (par exemple 1 tick = 1 min simulée) avec un budget CPU.
- Afficher un **rapport d'absence** : XP gagnée, objets, événements du monde simulé (« Le guilde Fer-Noir a pris le contrôle de la mine Est »).
- Protéger contre la triche horaire (horloge système modifiée) : ignorer les deltas négatifs. Dans un jeu solo, ne pas aller plus loin.
- Le plafond observé dans le genre est souvent 24 h, mais les sources divergent, par exemple 18 h ou 24 h selon le jeu ou la version ([Melvor Idle 2 wiki](https://wikily.gg/melvor-idle-2), [itemlevel.net](https://itemlevel.net/is-melvor-idle-online-only/)). Clicker Heroes, à l'inverse, n'a pas de plafond ([blog Clicker Heroes](https://blog.clickerheroes.com/?p=1902)).

### 3.3 Équilibre actif / passif [CG]
- Le jeu actif doit être **plus efficace par minute** (×1,5 à ×3) sans rendre le passif inutile. Le joueur actif est récompensé, le joueur passif progresse quand même.
- Moyens d'y arriver : mini-jeux optionnels (clic sur un « point chaud » de minage), événements rares qui demandent une décision, combat manuel qui a un meilleur loot que l'auto-combat.
- Le passif doit rester **limité en files** : une seule action idle à la fois, et des slots supplémentaires comme récompense de progression.
- Éviter le clic répétitif pur (fatigue, RSI). Préférer les décisions aux clics.

---

## 4. Faux joueurs et économie à agents

### 4.1 Robinets et puits (faucets & sinks)
- Modèle de base : de la monnaie entre par des robinets (drops, quêtes, ventes aux PNJ) et sort par des puits. Il y a inflation quand les robinets dépassent les puits ([Ludgate — The F-Words of MMOs: Faucets](https://gamedeveloper.com/design/the-f-words-of-mmos-faucets), [1kx — Sinks & Faucets](https://medium.com/1kxnetwork/sinks-faucets-lessons-on-designing-effective-virtual-game-economies-c8daf6b88d05)).
- Les robinets sont théoriquement infinis, et les joueurs exploitent le chemin de moindre résistance : ils maximisent les meilleurs robinets et minimisent les puits ([DEV — Economy design in MMORPGs](https://dev.to/raiden_studio/economy-design-in-mmorpgs-how-to-manage-inflation-and-player-trade-mfp)).
- La progression d'équipement est un facteur fort de stagnation et d'hyperinflation ([MassivelyOP](https://massivelyop.com/2015/09/13/mmo-mechanics-economic-stagnation-in-mmo-economies/)).
- Précédent : l'économie fermée d'Ultima Online a échoué (thésaurisation, duplication) et a dû être ouverte ([Dirk Songuer — Virtual World Economies](https://publish.obsidian.md/dirksonguer/Virtual%20World%20Economies)).
- Recommandation **[CG]** : tenir un **grand livre** (`ledger`) qui enregistre chaque création et destruction de monnaie et d'objets par source. Un tableau de bord debug affiche le flux net par heure de jeu.

### 4.2 Découverte des prix
- **Agents à croyances de prix** (Doran & Parberry 2010, « Emergent Economies for Role Playing Games ») : chaque agent a une croyance `[min, max]` par marchandise, tire un prix dans cet intervalle, puis resserre ou décale l'intervalle selon le succès de la transaction ([rapport LARC-2010-03](https://webarchive.library.unt.edu/untfall2010/20101130170017/http://larc.unt.edu/techreports/LARC-2010-03.pdf), [BazaarBot sur Game Developer](https://gamedeveloper.com/design/bazaarbot-an-open-source-economics-engine)).
- Un agent en faillite est remplacé par un agent du métier actuellement le plus rentable, ce qui rééquilibre l'offre automatiquement ([GameDev.net — BazaarBot](https://gamedev.net/tutorials/programming/general-and-gameplay-programming/bazaarbot-an-open-source-economics-engine-r3206)).
- Implémentations de référence : Haxe (original), Java, C#, JS (Economia.js) ([GitHub bazaarBot](https://github.com/codehunt023/bazaarBot), [Economia](https://www.github.com/Jimimimi/economia)).
- **Carnet d'ordres** (double enchère) **[CG]** : ordres d'achat triés par prix décroissant, ordres de vente par prix croissant, appariement tant que `bid >= ask` et prix de transaction au milieu. Faisable en TS pour ~50 marchandises × quelques centaines d'agents à chaque tick de marché.
- Alternative légère **[CG]** : un prix par marchandise ajusté à chaque tick, `p *= 1 + α * (demande - offre) / max(offre, 1)`, avec bornes et lissage. À utiliser pour les marchés hors écran.
- Pour les objets uniques à affixes (non fongibles) **[CG]** : estimer la valeur par une fonction de score (somme pondérée des tiers d'affixes), puis appliquer un prix de référence × bruit par agent. Un carnet d'ordres n'est pas nécessaire.

### 4.3 Contrôle de l'inflation [CG]
- Ajouter des puits **proportionnels** à la richesse (taxe de marché en %, coûts qui montent avec le niveau), pas seulement des puits fixes.
- Les faux joueurs dépensent aussi : réparations, consommables, taxes. Ils retirent de la monnaie du système.
- Un **régulateur** invisible (« banque centrale ») ajuste légèrement les drops d'or des PNJ ou les taxes si l'indice des prix dérive de plus de ±X % sur N jours. Journaliser chaque intervention.
- Prévoir des marchandises « consommées par le monde » : nourriture des colonies, carburant, munitions. Elles créent une demande permanente.

### 4.4 Comportement des agents
- **IA par utilité** : chaque action reçoit un score calculé à partir de considérations normalisées (0–1) passées dans des courbes de réponse, puis multipliées ; l'agent choisit le meilleur score, éventuellement par tirage pondéré parmi les meilleurs. C'est l'architecture IAUS de Dave Mark ([gameai.com — IAUS](https://gameai.com/iaus.php), [GDC 2010 AI Summit](https://www.gamedeveloper.com/design/gdc-2010-day-1-2-ascending-the-ai-summit)).
- **Besoins** (style Sims) **[CG]** : jauges qui décroissent (faim, argent, ennui, ambition) et qui pilotent les considérations d'utilité.
- **Personnalités** **[CG]** : un vecteur de traits (cupidité, prudence, sociabilité, patience) qui pondère les courbes. Des archétypes donnent une lisibilité immédiate : « Le marchand », « Le grindeur », « Le PvP-iste », « Le crafteur », « Le casual » qui joue 30 min par jour.
- **Rythme de vie** **[CG]** : chaque faux joueur a des horaires de connexion (fuseau, régularité) et un taux d'abandon ou de retour. Des joueurs qui partent et arrivent rendent le monde crédible.
- **Progression des agents** **[CG]** : les agents gagnent de l'XP et du loot avec les mêmes formules que le joueur, mais en version analytique. Les classements restent cohérents.

### 4.5 Faire vivre les faux joueurs [CG]
- **Noms** générés procéduralement (syllabes, styles « pseudo gamer » avec chiffres et suffixes, quelques noms en clan `[TAG]`).
- **Chat** à base de gabarits déclenchés par des événements réels de la simulation (« WTS Épée runique T3 20k », « qqn pour boss Golem ? », « gg » après un drop rare). Jamais de chat sans lien avec l'état du monde.
- **Classements** (niveau total, richesse, kills de boss), mis à jour à partir de l'état simulé.
- **Événements mondiaux** : un boss mondial que les faux joueurs attaquent aussi, des pénuries, des guerres de guildes, des « annonces serveur » (« Xx_Kael_xX vient d'atteindre 99 Pêche ! »).
- **Traces visibles** : annonces du marché, objets « craftés par <nom> », tombes et camps abandonnés.
- **Réputation et relations** : des agents qui se souviennent du joueur (commerce honnête, aide en combat).

### 4.6 Simulation à bas coût
- **LOD de simulation** : simulation complète près du joueur et proxy abstrait au loin. Beaucoup de jeux utilisent deux niveaux ([Chenney — Simulation Level of Detail](https://www.academia.edu/52854015/Simulation_Level_Of_Detail), [Diamanti & Thue, AIIDE 2019](https://ojs.aaai.org/index.php/AIIDE/article/view/5219)).
- Des LOD graduels plutôt qu'un interrupteur on/off ([Brom et al.](https://core.ac.uk/works/16904818)), et un LOD hiérarchique par groupe pour les foules ([Osborne & Dickinson](https://core.ac.uk/download/55114.pdf)).
- L'objectif est la cohérence : le joueur ne doit pas percevoir la réduction ([O'Halloran, TCD 2016](https://publications.scss.tcd.ie/theses/diss/2016/TCD-SCSS-DISSERTATION-2016-055.pdf)).
- Fréquences de tick recommandées **[CG]** :
  - Rendu à 60 FPS, logique de jeu proche du joueur à 20–30 Hz (pas fixe).
  - Agents visibles à l'écran : décision IA toutes les 0,5 à 2 s, et pas à chaque frame.
  - Agents hors écran : un tick abstrait toutes les 10 à 60 s, avec des résultats statistiques (« 3 h de minage → +N minerai, ±bruit »).
  - Marché : appariement toutes les 5 à 30 s de jeu ; économie macro (prix de référence, populations) toutes les minutes de jeu.
- Étaler la charge **[CG]** : répartir les agents en N groupes (round-robin) traités un groupe par tick.
- Viser au départ 100 à 500 faux joueurs abstraits, dont ≤ 30 incarnés à l'écran. **[CG]**

---

## 5. Architecture du jeu navigateur

### 5.1 Boucle à pas fixe
- Accumulateur : ajouter le temps de frame, le plafonner (0,25 s), exécuter `update(dt)` tant que `acc >= dt`, puis faire le rendu avec l'interpolation `alpha = acc / dt` ([Gaffer On Games — Fix Your Timestep](https://gafferongames.com/post/fix_your_timestep/)).
- Le plafond évite la « spirale de la mort » quand la simulation ne suit plus ([GameDev.net](https://www.gamedev.net/blogs/entry/2262574-thoughts-on-fix-your-timestep-and-the-spiral-of-death)).
- Navigateur **[CG]** : `requestAnimationFrame` est suspendu dans un onglet inactif. Traiter le retour d'onglet comme une **absence hors ligne** (§3.2) plutôt que d'exécuter des milliers de ticks d'un coup. Écouter `visibilitychange`.
- Séparer strictement `sim` (pur, sans DOM ni Canvas) et `render` (lecture seule de l'état). **[CG]**

### 5.2 ECS ou POO simple [CG]
- Pour ce projet, privilégier des **données simples et sérialisables** (objets JSON-compatibles) avec des **systèmes = fonctions pures** `(state, dt, rng) => void`. C'est un « ECS léger » sans librairie.
- Une librairie ECS complète (bitecs, etc.) ne se justifie que pour des milliers d'entités actives à l'écran, ce qui n'est pas notre cas.
- Éviter les classes avec méthodes dans l'état sauvegardé : `JSON.stringify` perd le prototype. Garder les classes pour les services sans état (renderer, input).
- Un seul objet racine `GameState`, et toutes les entités référencées par **ID** (pas de références directes), pour une sérialisation triviale.

### 5.3 RNG déterministe avec graine
- sfc32 et mulberry32 sont les choix courants en JS pour le compromis vitesse/qualité. mulberry32 a un état de 32 bits, sfc32 de 128 bits et une période plus longue ([bryc — PRNGs.md](https://github.com/bryc/code/blob/master/jshash/PRNGs.md)).
- Ils ne sont **pas** cryptographiques **[CG]**, ce qui ne pose aucun problème ici.
- Pratique **[CG]** :
  - Plusieurs flux nommés (`rng.loot`, `rng.world`, `rng.agents`, `rng.cosmetic`), pour qu'ajouter un tirage cosmétique ne décale pas les tirages de loot.
  - L'état des RNG est stocké dans la sauvegarde.
  - Les graines sont dérivées par hachage (`hash(worldSeed, "zone:12")`) pour la génération procédurale reproductible.
  - Bannir `Math.random()` dans `sim/` grâce à une règle ESLint `no-restricted-properties`.

### 5.4 Versionnage et migration des sauvegardes [CG]
- Enveloppe : `{ schemaVersion: number, gameVersion: string, savedAt: number, data: {...} }`.
- Migrations **séquentielles et pures** : `migrations[n]: (dataVn) => dataVn+1`. Au chargement, appliquer de `schemaVersion` jusqu'à la version courante. Ne jamais modifier une migration déjà publiée.
- Garder des **fixtures** de vraies sauvegardes de chaque version dans `tests/saves/vN.json`. Un test CI charge chaque fixture, migre et valide le schéma, par exemple avec zod ou un validateur maison.
- Avant migration, copier la sauvegarde brute dans `localStorage['save_backup_vN']` et garder les 3 dernières sauvegardes en rotation.
- Valeurs par défaut lors du chargement (`deepMerge(defaults, loaded)`) pour les nouveaux champs. Le contenu inconnu (ID d'objet supprimé) est converti en objet « relique » ou en compensation, jamais en crash.
- localStorage est limité à ~5 Mo par origine et synchrone. Compresser (lz-string ou CompressionStream), sauvegarder toutes les 30 à 60 s et sur `visibilitychange`/`pagehide`. Si la taille devient critique, passer à IndexedDB.
- Export/import de sauvegarde (texte base64) dans les options : c'est un filet de sécurité indispensable.
- GitHub Pages : toutes les versions partagent la même origine `user.github.io`. Préfixer les clés localStorage par le nom du jeu.

### 5.5 Rattrapage hors ligne [CG]
- Ordre au chargement : migrer, calculer `elapsed`, appliquer la simulation hors ligne (analytique ou macro-ticks par lots dans des `setTimeout`/microtâches, avec une barre de progression si la durée dépasse 200 ms), produire le rapport, puis reprendre la boucle normale.
- Les **mêmes fonctions** servent au calcul hors ligne et aux agents abstraits hors écran. C'est un seul code à tester.
- Le résultat doit être déterministe à graine et durée égales, ce qui le rend testable.

### 5.6 Performance Canvas 2D [CG]
- Pré-rendre les sprites et tuiles dans des `OffscreenCanvas`/canvas cache, puis faire un `drawImage` par entité. Ne jamais redessiner pixel par pixel à chaque frame.
- Mettre en cache la couche de tuiles statiques par « chunk » et ne la redessiner que si elle change.
- Pixel-art : `ctx.imageSmoothingEnabled = false`, échelle entière, coordonnées arrondies (`Math.round`), canvas de résolution basse mis à l'échelle via CSS `image-rendering: pixelated`.
- Limiter les changements d'état (`fillStyle`, `font`, `globalAlpha`) en regroupant les appels par type. Le texte est coûteux : mettre en cache les labels.
- Culling : ne dessiner que ce qui est dans la caméra.
- L'UI complexe (inventaire, marché, chat) en **DOM/HTML** par-dessus le canvas est plus simple, plus accessible et moins coûteuse que de la redessiner en Canvas.
- Profiler avec l'onglet Performance de Chrome, et viser < 4 ms par frame pour la sim + le rendu.

### 5.7 Pixel-art procédural sans assets [CG]
- Sprites définis comme **petites matrices de chaînes** dans le code (`"..##..", ".#oo#."`) plus une palette, rasterisés au démarrage en canvas cache.
- Génération par **symétrie miroir** et bruit à graine (le classique « space invaders generator » : demi-grille aléatoire puis miroir), puis contour automatique (outline sombre) et ombrage par décalage.
- Variantes d'objets par **palette swap** : la même silhouette d'épée en couleurs fer, acier ou mithril selon le tier, et une teinte liée à la rareté.
- Terrain : bruit de valeur ou de Perlin/Simplex à graine (implémentation maison de ~60 lignes) pour les biomes, et autotiling 4 ou 8 bits pour les bordures.
- Palette restreinte et cohérente (16 à 32 couleurs) pour l'unité visuelle.
- Icônes d'affixes et de compétences : glyphes composés à partir de primitives (cercle, losange, éclair) pour rester lisibles à 16×16.

---

## 6. Processus de développement itératif par agents IA

### 6.1 Tranches verticales [CG]
- Chaque incrément livre **une fonctionnalité jouable de bout en bout** (données, sim, UI, sauvegarde, test), même minimale. Pas de « couche moteur » des semaines durant sans gameplay.
- Taille cible : une tranche est revue et testée en une session d'agent, avec un diff de quelques centaines de lignes au plus.
- Toute tranche qui touche l'état sauvegardé inclut sa migration et sa fixture.

### 6.2 Hygiène de la feuille de route [CG]
- Garder un seul fichier `docs/ROADMAP.md` avec les sections *Now / Next / Later / Done*, et des items courts avec un critère d'acceptation.
- Un `docs/DECISIONS.md` (ADR courts) note les choix d'architecture et leur justification, pour que les agents suivants ne les défassent pas.
- Un `docs/CHANGELOG.md` est affiché en jeu (« Nouveautés ») : le joueur voit le jeu évoluer.
- Commencer chaque session d'agent par la lecture de ROADMAP, DECISIONS et des tests en échec, et la finir par la mise à jour de ces fichiers.

### 6.3 Tests automatisés de la logique de jeu [CG]
- Vitest (natif Vite). La sim est pure et déterministe, donc tout est testable sans navigateur.
- **Invariants de simulation** (tests de propriétés, éventuellement avec fast-check) :
  - pas d'argent ou de quantité négative ;
  - conservation : `Δmonnaie = Σrobinets − Σpuits` selon le ledger ;
  - aucun objet orphelin et aucun ID dupliqué ;
  - la sauvegarde fait un aller-retour `load(save(s)) == s`.
- **Tests d'équilibre économique** : simuler 30 jours de jeu avec 200 agents et une graine fixe, puis vérifier que l'indice des prix reste dans [0,5×, 2×] de la référence, qu'aucune marchandise ne passe à prix 0 ou infini, que la masse monétaire croît de moins de X % par jour et que moins de Y % des agents font faillite.
- **Tests de rythme** : un bot « joueur moyen » scripté atteint le niveau 10 en 8 à 15 min, débloque la zone 2 en moins d'1 h, etc. Ils échouent si une modification casse le pacing.
- **Tests de snapshot** sur la génération procédurale : une graine donne un résultat attendu, pour détecter les changements involontaires.
- **Tests de migration** : toutes les fixtures `tests/saves/*.json` se chargent sans erreur.
- Mode « headless sim » en CLI (`npm run sim -- --days 30 --seed 42`) qui produit un CSV de statistiques pour l'analyse d'équilibre.

### 6.4 Télémétrie locale de playtest [CG]
- Un module `stats` en localStorage, **sans réseau**, compte le temps par activité, l'XP/heure par compétence, l'or gagné et dépensé par source, les morts, les drops par rareté, les temps entre déblocages, les sessions (début, fin, durée).
- Un écran debug caché (touche F9 ou `?debug=1`) affiche les graphes et un bouton « exporter JSON ». L'utilisateur peut fournir ce fichier aux agents pour rééquilibrer.
- Comparer les mesures aux temps-cibles de §3.1 pour savoir quoi rééquilibrer.

### 6.5 Compatibilité ascendante des sauvegardes [CG]
- Règle d'or : **une sauvegarde d'une version publiée doit toujours se charger** dans toutes les versions futures.
- Les IDs de données sont immuables : on renomme le libellé, jamais l'ID. Une suppression devient « déprécié » avec un mapping de conversion.
- Les rééquilibrages ne détruisent pas les acquis : on compense (remboursement de matériaux, re-roll gratuit) plutôt que de nerfer silencieusement les objets possédés.
- Bloquer l'écriture de sauvegarde si la migration a échoué, conserver la sauvegarde d'origine et afficher un message clair avec l'export.

### 6.6 Feature flags [CG]
- Un objet `flags` (dans le code et surchargeable via `?flags=market2,newCombat` ou l'écran debug) permet de livrer du code inactif et de l'activer quand il est prêt.
- Les fonctionnalités expérimentales qui écrivent dans la sauvegarde stockent leurs données dans un sous-objet dédié (`data.experimental.market2`), ce qui permet de les supprimer proprement.
- Retirer les flags une fois la fonctionnalité stabilisée, pour éviter la dette.
- Le déploiement GitHub Pages passe par une GitHub Action sur `main` qui lance tests, build et deploy. Aucun déploiement si un test échoue.

---

## Top 15 règles à appliquer

1. **Simulation pure et déterministe** : `sim/` n'importe ni DOM ni Canvas, ne lit jamais `Math.random()` ni `Date.now()` directement ; RNG à graine et temps injectés ([bryc PRNGs](https://github.com/bryc/code/blob/master/jshash/PRNGs.md)).
2. **Pas de temps fixe avec accumulateur plafonné** ; le rendu interpole ([Fix Your Timestep](https://gafferongames.com/post/fix_your_timestep/)).
3. **Une seule fonction de simulation** sert au jeu actif, au hors ligne et aux agents hors écran (abstraite par LOD) ([Chenney](https://www.academia.edu/52854015/Simulation_Level_Of_Detail)).
4. **Sauvegarde versionnée et migrations séquentielles testées** sur des fixtures réelles ; backup avant migration ; export/import texte.
5. **IDs de contenu immuables** ; on stocke `id + tier + roll + seed` et on recalcule les stats depuis les définitions.
6. **Ledger de l'économie** : chaque robinet et chaque puits est instrumenté ; le flux net est surveillé en test ([Ludgate](https://gamedeveloper.com/design/the-f-words-of-mmos-faucets)).
7. **Des puits proportionnels à la richesse** (taxes en %, coûts croissants) en plus des puits fixes ; les échecs de craft et les réparations détruisent de la valeur.
8. **Faux joueurs pilotés par l'IA par utilité et des besoins**, avec personnalités et horaires de connexion ; croyances de prix à la Doran & Parberry ([IAUS](https://gameai.com/iaus.php), [BazaarBot](https://gamedeveloper.com/design/bazaarbot-an-open-source-economics-engine)).
9. **Tout ce que disent les faux joueurs découle d'un événement réel de la simulation** (chat, annonces, classements) : jamais de figurants vides.
10. **Affixes préfixe/suffixe bornés par l'ilvl et des groupes exclusifs** ; chaque objet de valeur a au moins une source ciblable ([PoE Wiki — Affix](https://www.poewiki.net/wiki/Affix)).
11. **Protection contre la malchance visible** (pity doux et dur, anti-doublon de set) ([OSRS Wiki](https://oldschool.runescape.wiki/w/Bad_luck_mitigation)).
12. **Une courbe d'XP unique paramétrée et des temps-cibles par palier, vérifiés par un test** ; coûts exponentiels contre production polynomiale ([Math of Idle Games I](https://gamedeveloper.com/design/the-math-of-idle-games-part-i)).
13. **Le contenu horizontal avant le vertical** dès le mid-game ; prestige et saisons avec des jalons qui adoucissent la réinitialisation ([Wikipedia — Incremental game](https://en.wikipedia.org/wiki/Incremental_game)).
14. **Rétention éthique** : objectifs visibles, quotidiennes rattrapables, rapport d'absence, aucune punition pour une absence.
15. **Tranches verticales jouables + ROADMAP/DECISIONS/CHANGELOG à jour + CI bloquante** (invariants, équilibre, migrations) avant chaque déploiement GitHub Pages.
