# Quests 5: the words release B pastes in (ticket B1)

Final words for the givers and the talk of the town of quests 8 to 11. They cannot stand in the game before their quests do (`tests/fl-lines.test.ts`).
B1 pastes each row where its comment says, then deletes this file. The cards themselves are in `src/data/questvale2.ts`.

## `src/data/waysidelines.ts`
```ts
  // weirkeeper, beside the other rung 1 lines of the seat
    q_mended_twice_ask: r(1, '', "Hold this end, {player}. Good. Now tell me that hole isn't...", true),
    q_mended_twice_end: r(1, '', "Said it, didn't I? All the way to the end. I'll not make a habit of..."),
  // weirkeeper, after q_what_weir_keeps_done
    q_mended_twice_done: r(2, '', "Holds all night now, that net. The water's had a good look at it, and thinks...* / Finished a sentence for you once, {player}. I've been resting since."),

  // sparrer, beside the other rung 1 lines of the seat
    q_second_sack_ask: r(1, '', "Do you sew, {player}? My thumbs have started to. Nobody asked them.", true),
    q_second_sack_end: r(1, '', "Left one, right one, me. My ribs learned something there."),
  // sparrer, after q_three_clean_done
    q_second_sack_done: r(2, '', "Two can be hit at once now, {player}. Nobody waits. I call that a kindness. / Which sack is yours? The one that hits harder. My shoulder can tell them apart.*"),
```

## `src/data/townlines.ts`
```ts
  // gate_wardens, a group "Round the walls (data/questvale2.ts): on offer, just claimed." with the other rung 1 lines
    q_slow_to_let_go_ask: r(1, '', "W: There's a cart at the gate. T: There's most of a cart at the gate.", true),
    q_slow_to_let_go_end: r(1, '', "W: South road's clear. T: Clearer. He's never seen it clear."),
    q_next_boots_ask: r(1, '', "W: Lift that bag for me. T: One finger will do. That's the trouble.", true),
    q_next_boots_end: r(1, '', "W: That's a good bag. T: That's a heavy bag. It's better."),
  // gate_wardens, after q_light_past_the_wall_done
    q_slow_to_let_go_done: r(2, '', "W: That cart came by again. T: In the very middle of the road. / W: Nothing has hold of the carts now. T: Only the carters."),
    q_next_boots_done: r(2, '', "W: The bag's been out once. T: And come back. Flat. We were so proud. / W: Nobody signed for that bag. T: They buckled it up after. That'll do."),
```

## `src/data/chatlately.ts`, in `QUEST`, after `q_one_too_many`
```ts
  q_second_sack: quest(['two sacks at the ring now, so no queue. {p} has ruined a good excuse', 'I got hit twice this morning, both at once. I have {p} to thank'], ['A there are two of them now|B two what?|A sacks. ask {p}|B and you still got hit by both', 'A who is the new sack for?|B whoever is next. {p} saw to that|A I was next|B then duck']),
  q_slow_to_let_go: quest(['that cart got away in the end. {p} saw to it, and the carter has not looked back', 'one warden told {p} "well done". the other one said "nearly". that is high praise'], ['A is the south road safe?|B safer. {p} was down there|A how much safer?|B walk in the middle', 'A my uncle drives that cart|B then he owes {p} a drink|A he owes everybody a drink']),
  q_mended_twice: quest(['the man at the weir said a whole sentence to {p}. a WHOLE one', 'there is a net again, so there is fish again. thank {p}, then pass the fish'], ['A did he tell {p} who cut it?|B he finished his sentence|A and?|B and it was not about that', 'A the net at the weir is holding|B {p} helped with that|A how long do you think it will...|B now YOU are doing it']),
  q_next_boots: quest(['{p} filled the bag by the gate. I was new once. I had a hat and a stick', 'whoever comes in by that gate next will have a better first day than mine. thank {p}'], ['A whose is the bag by the gate?|B nobody\'s yet. {p} filled it|A can I have it?|B are you new?|A ...no', 'A did you move the bag?|B no|A did {p}?|B {p} filled it. nobody MOVED it']),
```
