# Battle accuracy and outcome presentation

## Authoring combat rules

World → Configuration → Combat Rules provides the three World-owned percentages.

| Rule | Default |
| --- | ---: |
| Base miss chance | 5% |
| Maximum natural miss chance | 10% |
| Miss chance per level difference | 1 percentage point |

The engine uses current combatant levels, including level-ups and restored progression. The natural miss chance is the base plus the target's level minus the attacker's level multiplied by the per-level rate. It clamps this value between zero and the natural maximum. It then subtracts accuracy, adds evasion, subtracts the Move's modifier, and clamps the final miss chance to 0–100%. Hit chance is the complement.

Equal levels have 95% hit chance with default rules and no modifiers. A five-level disadvantage gives 90%, and a five-level advantage gives 100%. A natural maximum of zero eliminates natural misses. Situational modifiers still apply. All three rule fields accept fractions and explicit zero.

Weapons, armor and the two equipped ring slots contribute their signed Accuracy modifier and Evasion modifier, in percentage points. Positive accuracy makes the bearer more likely to connect; negative accuracy makes the bearer less likely to connect. Positive evasion makes the bearer harder to hit; negative evasion makes the bearer easier to hit. Each authored modifier ranges from -100 to 100. Equipped modifiers refresh with equipment changes.

Status Effects have additive accuracy and evasion modifier kinds. Per-stack modifiers scale linearly with active stacks. Turn off Per Stack to apply a fixed modifier while the status is active. Blindness with accuracy -30 changes an equal-level neutral matchup to 65% hit chance; Focus +5 changes it to 100%.

## Learned Moves and BAStard

Enable Check accuracy on an offensive Move to roll against its resolved target. The Move's own modifier stacks with its bearer's equipment and active statuses. Checked Moves consume their normal PP cost on a miss and run Use so authors can write custom feedback. The guarded damage, healing and targeted status operations reject effects on the missed target. Unchecked Moves retain normal effect execution and cost rules. An unchecked Heal can work against a recipient of any level.

Read the ordinary event properties in Use, After Use, or battle response handlers.

| Property | Meaning |
| --- | --- |
| `event hitChance` | Snapshotted percentage, or `false` when unchecked |
| `event accuracyChecked` | The engine made a committed accuracy decision, including 0% and 100% |
| `event attackConnected` | The attack connected |
| `event hitResult` | `"hit"`, `"miss"`, `"blocked"`, `"prevented"`, or `false` |
| `event criticalHit` | The existing Luck-based critical flag for a basic attack |

Use receives a checked Move's hit or miss immediately. After Use and actionResolved receive the final result. A connected damage attempt that removes zero HP is blocked. A checked status-only contact is a hit. A supportive action without a damage attempt is neutral. A script error is reported independently from these facts.

For example:

```bastard
set result to event hitResult
if result is "miss" then
    print "The fireball sails past its target."
    return false
end
return battle physical damage event target 25
```

A Can Use handler may read a prospective `event hitChance` for a checked Move with a valid candidate target. Its four committed-outcome facts are false. With no valid candidate target or an unchecked Move, hitChance is false. A numeric 0 remains a valid probability. Can Use spends no PP, commits no action and consumes no accuracy RNG. Execution calculates against the final resolved target after action rules and retargeting.

## Presentation

Definitions → Battle Presentations contains a shared viewport overlay and its impact cue, plus Hit, Miss and Blocked groups. Each group has an optional target sprite animation name, Sprite Effect and World Sound Effect. Additional cue effects fire for a genuine hit. Critical attacks use the existing hit or blocked reactions. Neutral actions use their authored overlay and no outcome-specific reaction.

For separate impact audio, author one overlay with its invariant swing or casting sounds and assign impact sounds in the three outcome groups. An overlay may be silent. Existing overlay audio is retained, so remove an embedded impact sound in your media editor if you assign a replacement sound to the presentation. The controller plays the chosen impact sound once at the authored cue or fallback impact. Skipping animations still permits enabled sound effects. Renaming a sound updates its presentation assignments. Clear referenced assignments before deleting a sound.

The runtime distinguishes normal presentation completion, interruption of an unfinished presentation, and hard cancellation. With normal completion, committed impact audio can continue through later actions and natural battle completion on the same active map. Audio tails finish independently of the action queue. Explicit interruption stops the unfinished presentation's own sound. Hard cancellation stops all owned presentation sounds. World, map and audio retirement stop the affected owned audio as well. Presentation-only cleanup leaves unrelated sound commands playing.

The visual hold ends at the latest applicable end time among the viewport overlay, target animation and Sprite Effects. Each reaction begins at its authored cue. Their durations overlap when they run together. A looping reaction holds for at least one authored cycle, and a single-frame reaction with a positive frame duration also establishes a finite hold. Missing or invalid media contributes no runtime hold. When animations are disabled, the outcome sound can still play without a visual hold.

In the combined editor preview, select Hit, Miss, Blocked or Neutral, choose the target sprite and sample HP/damage, and press Play. Hit has actual sample HP loss capped at available HP; Miss, Blocked and Neutral preserve HP. A zero-damage Hit illustrates status-only contact. The preview uses the runtime's authored animation duration calculation. Its visual timeline can finish while the impact sound continues. Explicit pause, reset, scrub or replacement stops the corresponding playback. Scrubbing or selecting a cue previews the state silently, and Reset and Play rearm impact playback. Leaving Definitions disposes the outgoing preview and stops its owned audio immediately, even during a sound tail or a pending play request. Returning to Definitions reconstructs the inspector with its saved preview state and waits for the author to initiate playback.

## Demonstration World

Open [battle-accuracy-lab.tqworld](../examples/battle-accuracy-lab.tqworld) in the editor and enter Test. The same package runs using `game.html?world=examples/battle-accuracy-lab.tqworld` when serving the `src` directory. The lab uses the existing Mole sprite and dungeon textures, a silent copy of the practice swing overlay, and three original short synthesized WAV cues.

The player starts at (6, 5), facing north, with a level-10 party leader and Practice Mace equipped. Five stationary practice targets occupy row 2.

| X | Target | Basic hit chance with starting equipment |
| ---: | --- | ---: |
| 2 | Higher-level Mole, level 15 | 90% |
| 4 | Equal-level Mole, level 10 | 95% |
| 6 | Guaranteed-hit Mole, level 5 | 100% |
| 8 | Guaranteed-block Mole, level 5 | 100%, zero damage against high defense |
| 10 | Guaranteed-miss Mole with Perfect Evasion Ring | 0% |

Walk into a target to begin battle. Attack the guaranteed targets to hear and see the three different impact outcomes immediately. Use Fireball (checked, neutral modifier), Big Slow Fireball (checked, -5 pp), or Heal (unchecked). The Practice Blindness self Move applies accuracy -30; Focus removes blindness and applies accuracy +5. Equip the available Focus Ring to test its +5 accuracy and +10 evasion. Restart Test to reset the lab. The guaranteed chances in the table assume the starting loadout and no applied statuses.

## Verification

Final cleanup verification used Node 24.19.0. The deterministic editor regressions cover committed tab exit during playback, pending audio resolution after disposal, Test entry after visual completion, reconstruction with the saved preview state, same-tab and cancelled navigation, and preservation of the destination Assets preview.

| Collection | Local pre-cleanup baseline | Final cleanup |
| --- | ---: | ---: |
| Dedicated accuracy | 15/15 | 15/15 |
| Focused Node regressions | 246/246 | 249/249 |
| Broad Node regressions (completed tests) | 1,529/1,550 | 1,532/1,553 |
| Existing failed tests | 21 | 21 |
| Incomplete legacy migration builder test | 1 | 1 |
| Newly failing tests | 0 | 0 |

Commands run from the repository root:

```sh
node --test src/tests/suites/BattleAccuracy/accuracy.cjs
node --test --test-concurrency=4 src/tests/suites/BattleAccuracy/accuracy.cjs src/tests/suites/BAStard/{battleResponseTests,battleAdapterTests,moveExecution,statusExecution,battlePresentation,itemActionTests,audioAdapterTests,codeEditorTests}.cjs src/tests/suites/Party/{statusEffects,statusDefinitions}.cjs src/tests/suites/BattlePresentation/{stageTwo,stageThree,stageFour,stageFive,stageSix,stageEight,stageNine,combinedPreview,previewBattleRegressions}.cjs
node --test --test-isolation=none --test-reporter=tap src/tests/suites/Editor/battleAccuracyBrowser.cjs
```

The broad collection used all 160 `src/tests/suites/**/*.cjs` files excluding those whose source contains `playwright` or `editorBrowser.cjs`. The sandbox's default Node test runner reported suite-file counts, so the individual test totals and names were collected by running each selected file with `node --test --test-isolation=none --test-reporter=tap`, up to four files concurrently, against the pre-cleanup snapshot and final source. The 21 failed test names match exactly across both runs. They occur in Natural Syntax Acceptance, Storage, Definition Creation, Image Pool Workspace, Map Placement Inventory, Party Moves, Lighting Quantization and Shared Image Retirement Stage 7. The local checkout contains the legacy overlay migration tool. Its archive-builder test was killed (exit 137 on an isolated retry), and the other six migration tests passed across both revisions. These local totals therefore differ from the supplied archive review, which reported the missing migration tool as an additional failure.

The strengthened Firefox integration test uses a temporary accuracy lab variant with 12-second impact WAVs and a three-frame reaction. It checks disposal during Maps entry and immediately at Test entry with outgoing media state captured before and after the same tab change. It also requires the expected impact media records, IDs and native playback events for hit, miss and blocked actions in Test and standalone.

Firefox 157.0 launched with Playwright in the sandbox. Local HTTP binding was unavailable, so the test used its existing Playwright request routing fallback. The first run timed out waiting for actual impact audio playback after visual completion. A second run timed out during the original overlay preview with its video clock stalled at zero. A separate native media probe produced `OnMediaSinkAudioError`. Two temporary, reduced browser checks used Firefox's mock audio output device and genuine HTML media elements. One passed the Maps-entry disposal assertion and reconstructed the preview on return to Definitions, then timed out waiting for the replacement audio's native `playing` event. The other passed normal visual completion with attached, playing audio and immediate Test-entry disposal. The mock output device did not advance the audio clock. Full Firefox integration verification and manual audible playback confirmation remain outstanding in an environment with working media output.
