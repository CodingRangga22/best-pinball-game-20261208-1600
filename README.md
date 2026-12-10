# Krakatoa Rising — 3D Volcano Pinball: Dragon Boss, Two Scoring Ramps, 2-Ball Lock Multiball, Eruption Tiers & Jackpot

[![Rank](https://make.fun/badge/best-pinball-game-20261208-1600/CodingRangga22/best-pinball-game-20261208-1600/rank.svg)](https://make.fun/bounty/best-pinball-game-20261208-1600)
[![Reward](https://make.fun/badge/best-pinball-game-20261208-1600/CodingRangga22/best-pinball-game-20261208-1600/reward.svg)](https://make.fun/bounty/best-pinball-game-20261208-1600)
[![Competition](https://make.fun/badge/best-pinball-game-20261208-1600.svg)](https://make.fun/bounty/best-pinball-game-20261208-1600)

An original volcano-themed pinball game built for the [Krakatoa Rising bounty on make.fun](https://make.fun/bounty/best-pinball-game-20261208-1600).

The table is a volcanic island seen in perspective: a dragon boss broods at the far end above three crater bumpers, two translucent ramps sweep behind it, and the whole playfield is one true physics table - every object is drawn exactly where its collider sits, projected through a single perspective transform.

Play it in a desktop browser: serve `game/` with any static server (for example `node serve.ts`, then open http://localhost:8080) and play with keyboard and mouse. No network request, no build step.

## How to play

- Hold Space to charge the plunger, release to launch the ball up the launch lane.
- Flippers: Left and Right arrow keys, or Z and /. Click PLAY (or the table) with the mouse to start; hold a table half to flip, hold the plunger lane to charge.
- Smash the three crater bumpers (500 points, and every hit builds the jackpot by 5,000). Ride the blue and green ramps behind the dragon (5,000 each) and knock the L-A-V drop plates flat for a 10,000 bonus. The spinner lane and the M-A-G rollover discs all score.
- Feed the dragon: mouth hits drain the KRAKATOA health bar (3 hits, then 5, then 8 per tier). Empty the bar with all three discs lit and ERUPTION fires for 25,000 - the centre post rises, and a mouth hit during the eruption window collects the whole jackpot.
- Lock two balls in the LOCK dock to start 3-ball MULTIBALL. Four missions track your progress on the left panel: LIGHT ALL MAGMA, LOCK 2 BALLS, BREATHE FIRE x3, ERUPTION.
- Light the M-A-G discs and knock all three L-A-V plates flat to raise the floor multiplier shown on the 2x-5x inserts, up to 5x on bumper and plate points; it resets when the ball number changes. 3 balls per game; the SHOOT AGAIN lamp saves one drain per ball number within 12.5 seconds of a launch.
- P pauses, M mutes, N starts a new game.
