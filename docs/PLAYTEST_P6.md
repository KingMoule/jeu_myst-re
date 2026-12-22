# Phase 6 • internal playtest notes

For the orchestrator and department leads only. These are seven lenses on scripted play in isolated
Chromium contexts and seeded simulations. No player data, real devices, interview results or subjective
scores. Do not infer enjoyment, discovery rates or retention from these checks.

## What changed

On the 213c3d8 production build, focusing a Help button and pressing Escape left the dialog open at
1280×720, 320×568 and 812×375. Refreshing Skills while the box launcher had focus dropped it on all
three. An Enter after losing focus on desktop opened chat. At 320 px, 10 next-rank lines were clipped
and skill rows measured 27 CSS px high. After the fixes the same probes found no clipped next-rank
lines or lost focus, Escape dismissed Help and the phone rows measured 44 px. The complete list is
longer (3.03 to 3.44 panel heights at 320 px). Keep the two short views available.

The first focus patch retained 106 detached launchers across 125 cycles. Keep the old DOM reference
outside the render callback scope. After isolating the selector lookup, the stress run on 8bcf749 plus
this patch measured zero retained launchers and 240 listeners at cycles 25, 50, 75 and 100 (4× CPU).
These totals are diagnostic. The regression asserts the detached launchers directly.

| Profile | Exercise and evidence | Decision for the lead |
| --- | --- | --- |
| Beginner | Start fresh, dismiss onboarding, open Help over Skills, traverse in both directions, leave with Escape. The launching control stays focused. | Ask a new tester to find Help without giving the shortcut. The script already knows it. |
| Short session | Pin a row, leave, reopen, verify the pin, then unpin. Enter and touch both reach the native button. | Keep this session-local. Test whether people expect it to survive a reload before changing storage. |
| Long session | Force 20 refreshes at the bottom of a filtered list. Check focus, filter and scroll. Exercise 100 phone open/close cycles in the stress run. | Preserve reading position on live updates. Check screen-reader announcements on hardware, especially on frequent XP ticks. |
| Optimizer | Exhaust a sale, repeat it 20 times and check balance, stock and ledger. Alternate filters ten times and compare serialized state. | No extra credit or progression in these cases. No balance change. Concurrent clients and the wider economy were outside this probe. |
| Collector | In progress means started and below the last rank. Unfound follows the discovery record even for a fully trained kind. Test both empty states and completed rows. | Avoid conflating ever found with currently displayed. Ask whether a third view for shelf gaps would actually help. |
| Demanding player | Cancel with the destructive control focused. Reopen the box after dismissing it during playback. Traverse with Tab and Shift+Tab and check for lost context. | Keep Escape local to one layer and preserve specialized cleanup. Test interruptions during long play by hand. |
| Phone | Tap, rotate from 320×568 to 812×375, check line width, return to 360×800. Existing checks distinguish a tap from a hold or swipe. | Try a physical small iPhone and Android with enlarged text. Check label wrapping and finger reach. |

## Reproduction

Use the current build and commands in QUALITY.md. The quick browser run includes the keyboard route.
The extended run adds WebGL, touch and rotation. Use --stress for throttled cycles. For logic checks run
tests/gathering2.test.ts and tests/gathering3.test.ts with two workers. Use a disposable save. No tests
need the owner's profile or home server. Preserve the P1 restore failure/retry check, P2 one-action
gesture check, P3 replay and P4 retention checks. Keep screenshots and raw errors local.

## Next review

QA should run the physical checks and give the findings to the UI lead. Design should observe one
unprompted first session and one returning session before expanding the filters. Ask the player to
pick a next goal and resume it after an interruption. Record misclicks and requests for help separately
from time spent reading. Have the orchestrator assign shared UI files to one integration owner.
