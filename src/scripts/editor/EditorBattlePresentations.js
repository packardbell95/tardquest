"use strict";

/** Authoring controls for World-owned combat presentation definitions. */
Object.assign(Editor, {
    createBattleReferenceSelect(definitions, selectedId, emptyLabel) {
        const select = document.createElement("select");
        select.appendChild(new Option(emptyLabel, ""));
        for (const definition of definitions) {
            const name = definition.name ?? definition.id;
            select.appendChild(new Option(name, definition.id));
        }
        select.value = selectedId ?? "";
        return select;
    },

    appendBattlePresentationReference($editor, definition, field, legend) {
        const $fieldset = document.createElement("fieldset");
        const $legend = document.createElement("legend");
        $legend.textContent = legend;
        const $select = this.createBattleReferenceSelect(
            this.world.getBattlePresentationDefinitions(),
            definition[field], "Use World default / no override");
        $select.addEventListener("change", () => {
            this.saveDefinitionChange(definition, next => {
                next[field] = $select.value || null;
            });
        });
        const $help = document.createElement("p");
        $help.className = "form-help";
        $help.textContent = "This selection defines presentation only. " +
            "Battle rules and damage remain engine-controlled. " +
            "Missing references use the World default, or no visual effect.";
        $fieldset.append($legend,
            this.createDefinitionControl(legend, $select), $help);
        $editor.appendChild($fieldset);
    },

    appendBattlePresentationDefinitionEditor($editor, definition) {
        const $fieldset = document.createElement("fieldset");
        const $legend = document.createElement("legend");
        $legend.textContent = "Playback and Reactions";
        $fieldset.appendChild($legend);
        const $overlay = this.createBattleReferenceSelect(
            this.world.getViewportOverlayDefinitions(),
            definition.overlayId, "No overlay");
        $overlay.addEventListener("change", () => {
            this.saveDefinitionChange(definition, next => {
                next.overlayId = $overlay.value || null;
                // We reset the cue because event names belong to the overlay.
                next.impactEvent = null;
                next.eventEffects = [];
            });
        });
        $fieldset.appendChild(this.createDefinitionControl(
            "Viewport Overlay", $overlay));

        const overlay = definition.overlayId
            ? this.world.getViewportOverlayDefinition(definition.overlayId)
            : null;
        const cueNames = [...new Set((overlay?.cues ?? [])
            .map(cue => cue.event))];
        const $impact = document.createElement("select");
        $impact.appendChild(new Option("Immediate / fallback impact", ""));
        for (const name of cueNames) {
            $impact.appendChild(new Option(name, name));
        }
        $impact.value = definition.impactEvent ?? "";
        $impact.disabled = !overlay || cueNames.length === 0;
        $impact.addEventListener("change", () => {
            this.saveDefinitionChange(definition, next => {
                next.impactEvent = $impact.value || null;
            });
        });
        $fieldset.appendChild(this.createDefinitionControl(
            "Impact Event", $impact));

        for (const outcome of BattlePresentationSchema.outcomes) {
            const group = document.createElement("fieldset");
            const legend = document.createElement("legend");
            const label = outcome[0].toUpperCase() + outcome.slice(1);
            legend.textContent = label;
            group.append(legend);
            for (const [suffix, name, definitions, empty] of [
                ["EffectId", "Sprite Effect", this.world.getSpriteEffectDefinitions(), "No sprite transformation"],
                ["SoundId", "Impact Sound", this.world.getSoundEffectDefinitions(), "No impact sound"],
            ]) {
                const field = outcome + suffix;
                const select = this.createBattleReferenceSelect(definitions, definition[field], empty);
                select.id = field;
                select.addEventListener("change", () => {
                    this.saveDefinitionChange(definition, next => next[field] = select.value || null);
                });
                group.append(this.createDefinitionControl(`On ${label} — ${name}`, select));
            }
            const field = outcome + "Animation";
            const animation = document.createElement("input");
            animation.id = field;
            animation.type = "text";
            animation.placeholder = "Optional, e.g. hurt";
            animation.value = definition[field] ?? "";
            animation.autocomplete = "off";
            this.configureDefinitionIdInput(animation);
            animation.removeAttribute("pattern");
            animation.addEventListener("change", () => {
                this.saveDefinitionChange(definition, next => next[field] = animation.value.trim() || null);
            });
            group.append(this.createDefinitionControl(`On ${label} — Sprite Animation`, animation));
            $fieldset.append(group);
        }

        const $events = document.createElement("fieldset");
        const $eventsLegend = document.createElement("legend");
        $eventsLegend.textContent = "Additional Cue Effects";
        $events.appendChild($eventsLegend);
        const $eventsHelp = document.createElement("p");
        $eventsHelp.className = "form-help";
        $eventsHelp.textContent = "Optional sprite transformations at other " +
            "named video cues, independent of the primary hit reaction.";
        $events.appendChild($eventsHelp);
        const events = definition.eventEffects ?? [];
        const effects = this.world.getSpriteEffectDefinitions();
        events.forEach((entry, index) => {
            const $row = document.createElement("div");
            $row.className = "combat-effect-property-row";
            const $cue = document.createElement("select");
            for (const name of cueNames) {
                $cue.appendChild(new Option(name, name));
            }
            $cue.value = entry.event;
            const $effect = this.createBattleReferenceSelect(
                effects, entry.effectId, "Select Sprite Effect");
            const change = (field, value) => {
                if (!this.saveDefinitionChange(definition, next => {
                    next.eventEffects[index][field] = value;
                })) {
                    this.updateDefinitionEditor();
                }
            };
            $cue.addEventListener("change", () =>
                change("event", $cue.value));
            $effect.addEventListener("change", () =>
                change("effectId", $effect.value));
            const $remove = document.createElement("button");
            $remove.type = "button";
            $remove.className = "combat-effect-remove";
            $remove.textContent = "×";
            $remove.title = "Remove cue reaction";
            $remove.addEventListener("click", () => {
                this.saveDefinitionChange(definition, next => {
                    next.eventEffects.splice(index, 1);
                });
            });
            $row.append($cue, $effect, $remove);
            $events.appendChild($row);
        });
        const availableCues = cueNames.filter(name =>
            !events.some(entry => entry.event === name));
        if (availableCues.length && effects.length) {
            const $add = document.createElement("button");
            $add.type = "button";
            $add.textContent = "+ Add Cue Reaction";
            $add.addEventListener("click", () => {
                this.saveDefinitionChange(definition, next => {
                    next.eventEffects ??= [];
                    next.eventEffects.push({
                        event: availableCues[0],
                        effectId: effects[0].id,
                    });
                });
            });
            $events.appendChild($add);
        }
        $fieldset.appendChild($events);

        const $help = document.createElement("p");
        $help.className = "form-help";
        $help.textContent = "Sprite transformations don't require a Hurt " +
            "animation. Impact events come from the selected overlay's " +
            "authored frame markers.";
        $fieldset.appendChild($help);
        const $layout = document.createElement("div");
        $layout.className = "battle-presentation-editor-layout";
        const $details = document.createElement("div");
        $details.className = "battle-presentation-editor-details";
        $details.appendChild($fieldset);
        $layout.appendChild($details);
        $editor.appendChild($layout);
        this.appendBattlePresentationPreview($layout, definition);
    },

    appendBattlePresentationPreview($editor, definition) {
        const state = this.battlePresentationPreviewState?.id ===
            definition.id &&
            this.battlePresentationPreviewState.world === this.world
            ? this.battlePresentationPreviewState : {
                id: definition.id,
                world: this.world,
                spriteId: this.spriteEffectPreviewSpriteId ?? "",
                hitResult: "hit",
                startingHp: 50,
                damagePoints: 12,
                timeMs: 0,
            };
        this.battlePresentationPreviewState = state;
        const $fieldset = document.createElement("fieldset");
        $fieldset.className = "battle-presentation-preview";
        const $legend = document.createElement("legend");
        $legend.textContent = "Battle Preview";
        const $help = document.createElement("p");
        $help.className = "form-help";
        $help.textContent = "Preview the authored overlay, Sprite " +
            "Effects, target Sprite animations, and impact-timed combat " +
            "UI. Sample HP and damage never change an actual battle.";
        const $sprites = document.createElement("select");
        $sprites.appendChild(new Option("Sample sprite", ""));
        const sprites = this.world.getSpriteDefinitions().filter(sprite =>
            EditorSpriteEffectPreview.resolveSpriteFrame(
                this.world, sprite.id) !== null);
        for (const sprite of sprites) {
            $sprites.appendChild(new Option(
                sprite.name ?? sprite.id, sprite.id));
        }
        $sprites.value = sprites.some(sprite =>
            sprite.id === state.spriteId) ? state.spriteId :
            (sprites[0]?.id ?? "");
        state.spriteId = $sprites.value;
        const $outcome = document.createElement("select");
        $outcome.append(new Option("Hit", "hit"),
            new Option("Miss", "miss"), new Option("Blocked", "blocked"), new Option("Neutral", "neutral"));
        $outcome.value = state.hitResult;
        const $startingHp = document.createElement("input");
        $startingHp.type = "number";
        $startingHp.min = "1";
        $startingHp.max = "999999";
        $startingHp.step = "1";
        $startingHp.value = String(state.startingHp);
        const $damage = document.createElement("input");
        $damage.type = "number";
        $damage.min = "0";
        $damage.max = "999999";
        $damage.step = "1";
        $damage.value = String(state.damagePoints);
        const $stage = document.createElement("div");
        $stage.className = "battle-presentation-preview-stage";
        const $canvas = document.createElement("canvas");
        $canvas.className = "battle-presentation-preview-canvas";
        $canvas.width = 368;
        $canvas.height = 228;
        $canvas.setAttribute("aria-label", "Battle target preview");
        const $video = document.createElement("video");
        $video.className = "battle-presentation-preview-video";
        $video.muted = true;
        $video.playsInline = true;
        $video.setAttribute("aria-label", "Viewport Overlay preview");
        $stage.append($canvas, $video);
        const $feedback = document.createElement("section");
        $feedback.className = "battle-presentation-preview-feedback";
        $feedback.setAttribute("aria-label", "Simulated battle UI");
        const $feedbackLabel = document.createElement("strong");
        $feedbackLabel.textContent = "Simulated target HP and battle log";
        const $hpRow = document.createElement("div");
        $hpRow.className = "battle-presentation-preview-hp-row";
        const $hpLabel = document.createElement("span");
        $hpLabel.textContent = "HP";
        const $hpMeter = document.createElement("progress");
        $hpMeter.setAttribute("aria-label", "Simulated target HP");
        const $hpText = document.createElement("output");
        $hpText.className = "battle-presentation-preview-hp-text";
        $hpRow.append($hpLabel, $hpMeter, $hpText);
        const $battleLog = document.createElement("p");
        $battleLog.className = "battle-presentation-preview-log";
        $battleLog.setAttribute("aria-label", "Simulated battle log");
        $feedback.append($feedbackLabel, $hpRow, $battleLog);
        const $transport = document.createElement("div");
        $transport.className = "combat-effect-preview-transport";
        const $play = document.createElement("button");
        $play.type = "button";
        $play.textContent = "Play";
        const $reset = document.createElement("button");
        $reset.type = "button";
        $reset.textContent = "Reset";
        const $slider = document.createElement("input");
        $slider.type = "range";
        $slider.min = "0";
        $slider.max = "1000";
        $slider.step = "1";
        $slider.setAttribute("aria-label", "Battle preview position");
        const $time = document.createElement("output");
        $time.className = "combat-effect-preview-time";
        $transport.append($play, $reset, $slider, $time);
        const $timeline = document.createElement("div");
        $timeline.className = "battle-presentation-preview-timeline";
        const $markers = document.createElement("div");
        $markers.className = "battle-presentation-preview-markers";
        const $playhead = document.createElement("div");
        $playhead.className = "battle-presentation-preview-playhead";
        const $impactMarker = document.createElement("div");
        $impactMarker.className = "battle-presentation-preview-impact";
        $impactMarker.title = "Impact";
        $timeline.append($markers, $impactMarker, $playhead);
        const $status = document.createElement("p");
        $status.className = "form-help battle-presentation-preview-status";
        const $spriteStatus = document.createElement("p");
        $spriteStatus.className = "form-help combat-effect-preview-status";
        const $limitations = document.createElement("p");
        $limitations.className = "form-help";
        $limitations.textContent = "These are sample HP and log values, " +
            "not combat calculations. The live game updates HP, the " +
            "battle log, and damage rumble at impact; it does not " +
            "display floating damage numbers. The dungeon scene is " +
            "not rendered here.";
        $fieldset.append($legend, $help,
            this.createDefinitionControl("Target Sprite", $sprites),
            this.createDefinitionControl("Simulated Outcome", $outcome),
            this.createDefinitionControl("Starting HP (sample)",
                $startingHp),
            this.createDefinitionControl("Damage (sample)", $damage),
            $stage, $feedback, $transport, $timeline, $status,
            $spriteStatus, $limitations);
        $editor.appendChild($fieldset);
        const preview = new EditorBattlePresentationPreview({
            definition,
            world: this.world,
            renderer: SceneRenderer,
            canvas: $canvas,
            video: $video,
            slider: $slider,
            timeLabel: $time,
            playButton: $play,
            markers: $markers,
            playhead: $playhead,
            impactMarker: $impactMarker,
            status: $status,
            spriteStatus: $spriteStatus,
            hitResult: state.hitResult,
            startingHp: state.startingHp,
            damagePoints: state.damagePoints,
            feedbackHost: $feedback,
            feedbackHpMeter: $hpMeter,
            feedbackHpText: $hpText,
            feedbackLog: $battleLog,
            spriteId: state.spriteId,
            timeMs: state.timeMs,
        });
        this.definitionPreviewCleanups.push(() => {
            state.timeMs = preview.timeMs;
            preview.dispose();
        });
        $sprites.addEventListener("change", () => {
            state.spriteId = $sprites.value;
            preview.loadSprite(state.spriteId);
        });
        $outcome.addEventListener("change", () => {
            state.hitResult = $outcome.value;
            preview.setOutcome(state.hitResult);
        });
        const updateSample = () => {
            const hp = Number($startingHp.value);
            const damage = Number($damage.value);
            const hpValid = Number.isInteger(hp) && hp >= 1 &&
                hp <= 999999;
            const damageValid = Number.isInteger(damage) && damage >= 0 &&
                damage <= 999999;
            if (!hpValid || !damageValid || !$startingHp.value ||
                !$damage.value) {
                return;
            }
            state.startingHp = hp;
            state.damagePoints = damage;
            preview.setSampleValues(hp, damage);
        };
        $startingHp.addEventListener("input", updateSample);
        $damage.addEventListener("input", updateSample);
        for (const field of [$startingHp, $damage]) {
            field.addEventListener("change", () => {
                updateSample();
                field.value = field === $startingHp
                    ? String(state.startingHp)
                    : String(state.damagePoints);
            });
        }
        $play.addEventListener("click", () => {
            if (preview.playing) {
                preview.pause();
            } else {
                preview.play();
            }
        });
        $reset.addEventListener("click", () => {
            preview.seek(0);
        });
        $slider.addEventListener("input", () => {
            preview.seek(preview.durationMs * Number($slider.value) / 1000);
        });
    },

    appendSpriteEffectPreview($editor, definition) {
        const $fieldset = document.createElement("fieldset");
        $fieldset.className = "combat-effect-preview";
        const $legend = document.createElement("legend");
        $legend.textContent = "Preview";
        const $description = document.createElement("p");
        $description.className = "form-help";
        $description.textContent = "Play, scrub, or edit keyframe timing " +
            "without starting a battle. Sprite colors and transformations " +
            "use the game's rendering pipeline.";
        const state = this.spriteEffectTimelineState?.effectId === definition.id
            ? this.spriteEffectTimelineState : {
                effectId: definition.id,
                progress: 0,
                selectedIndex: null,
            };
        this.spriteEffectTimelineState = state;
        const $canvas = document.createElement("canvas");
        $canvas.width = 368;
        $canvas.height = 228;
        $canvas.className = "combat-effect-preview-canvas";
        $canvas.setAttribute("aria-label", "Sprite Effect preview");

        const $sprites = document.createElement("select");
        $sprites.appendChild(new Option("Sample sprite", ""));
        const sprites = this.world.getSpriteDefinitions().filter(sprite =>
            EditorSpriteEffectPreview.resolveSpriteFrame(
                this.world, sprite.id
            ) !== null
        );
        for (const sprite of sprites) {
            $sprites.appendChild(new Option(
                sprite.name ?? sprite.id, sprite.id
            ));
        }
        const selectedId = this.spriteEffectPreviewSpriteId;
        $sprites.value = sprites.some(sprite => sprite.id === selectedId)
            ? selectedId : (sprites[0]?.id ?? "");
        this.spriteEffectPreviewSpriteId = $sprites.value;

        const $transport = document.createElement("div");
        $transport.className = "combat-effect-preview-transport";
        const $play = document.createElement("button");
        $play.type = "button";
        $play.textContent = "Play";
        const $reset = document.createElement("button");
        $reset.type = "button";
        $reset.textContent = "Reset";
        const $slider = document.createElement("input");
        $slider.type = "range";
        $slider.min = "0";
        $slider.max = "1000";
        $slider.step = "1";
        $slider.value = "0";
        $slider.setAttribute("aria-label", "Sprite Effect playback position");
        const $time = document.createElement("output");
        $time.className = "combat-effect-preview-time";
        $transport.append($play, $reset, $slider, $time);
        const $timeline = document.createElement("div");
        $timeline.className = "combat-effect-timeline";
        const $status = document.createElement("p");
        $status.className = "form-help combat-effect-preview-status";
        $fieldset.append($legend, $description,
            this.createDefinitionControl("Preview Sprite", $sprites),
            $canvas, $transport, $timeline, $status);
        $editor.appendChild($fieldset);

        const preview = new EditorSpriteEffectPreview({
            definition, world: this.world, renderer: SceneRenderer,
            canvas: $canvas, slider: $slider, timeLabel: $time,
            playButton: $play, status: $status,
        });
        const timeline = new EditorSpriteEffectTimeline({
            definition, preview, host: $timeline,
            selectedIndex: state.selectedIndex,
            onSelect: index => {
                state.selectedIndex = index;
                const disclosure = this.spriteEffectFrameDisclosureState;
                if (disclosure?.effectId === definition.id) {
                    disclosure.open.add(index);
                }
                for (const [frameIndex, $frame] of [
                    ...$editor.querySelectorAll(".combat-effect-keyframe"),
                ].entries()) {
                    $frame.classList.toggle("is-selected",
                        frameIndex === index);
                    if (frameIndex === index) {
                        $frame.querySelector("details").open = true;
                    }
                }
            },
            onCommit: (index, offset, fromKeyboard = false) => {
                state.selectedIndex = index;
                state.progress = offset;
                if (fromKeyboard) {
                    this.spriteEffectTimelineFocusIndex = index;
                }
                const saved = this.saveDefinitionChange(definition, next => {
                    next.keyframes[index].offset = offset;
                });
                if (!saved) {
                    this.spriteEffectTimelineFocusIndex = null;
                    state.progress = definition.keyframes[index].offset;
                    preview.definition = definition;
                    preview.seek(definition.keyframes[index].offset);
                    timeline.markers[index].style.left =
                        `${definition.keyframes[index].offset * 100}%`;
                }
            },
            onAdd: insertion => {
                const previousProgress = state.progress;
                const previousIndex = state.selectedIndex;
                const disclosure = this.spriteEffectFrameDisclosureState;
                const previousOpen = new Set(disclosure.open);
                disclosure.open = new Set([...previousOpen].map(index =>
                    index >= insertion.index ? index + 1 : index));
                disclosure.open.add(insertion.index);
                state.selectedIndex = insertion.index;
                state.progress = insertion.frame.offset;
                const saved = this.saveDefinitionChange(definition, next => {
                    next.keyframes.splice(insertion.index, 0,
                        insertion.frame);
                });
                if (!saved) {
                    disclosure.open = previousOpen;
                    state.progress = previousProgress;
                    state.selectedIndex = previousIndex;
                    timeline.selectMarker(previousIndex);
                }
            },
        });
        this.definitionPreviewCleanups.push(() => {
            timeline.dispose();
            preview.dispose();
        });
        preview.onProgress = progress => {
            state.progress = progress;
            timeline.setPlayhead(progress);
        };
        preview.seek(state.progress, false);
        const focusIndex = this.spriteEffectTimelineFocusIndex;
        this.spriteEffectTimelineFocusIndex = null;
        if (Number.isInteger(focusIndex)) {
            timeline.markers[focusIndex]?.focus({ preventScroll: true });
        }
        preview.loadSprite($sprites.value);
        $sprites.addEventListener("change", () => {
            this.spriteEffectPreviewSpriteId = $sprites.value;
            preview.loadSprite($sprites.value);
        });
        $play.addEventListener("click", () => {
            if (preview.playing) {
                preview.pause();
            } else {
                preview.play();
            }
        });
        $reset.addEventListener("click", () => preview.seek(0));
        $slider.addEventListener("input", () => {
            preview.seek(Number($slider.value) / 1000);
        });
        return timeline;
    },

    appendSpriteEffectDefinitionEditor($editor, definition) {
        const disclosure = this.spriteEffectFrameDisclosureState?.effectId ===
            definition.id ? this.spriteEffectFrameDisclosureState : {
                effectId: definition.id,
                open: new Set([0]),
            };
        this.spriteEffectFrameDisclosureState = disclosure;

        const $layout = document.createElement("div");
        $layout.className = "combat-effect-editor-layout";
        const $details = document.createElement("div");
        $details.className = "combat-effect-editor-details";
        $layout.appendChild($details);
        $editor.appendChild($layout);

        const $options = document.createElement("fieldset");
        const $legend = document.createElement("legend");
        $legend.textContent = "Effect Timing";
        $options.appendChild($legend);
        const $duration = this.createDefinitionNumberInput({
            value: definition.durationMs,
            minimum: 1,
            maximum: 60000,
            step: 1,
            required: true,
            onChange: value => this.saveDefinitionChange(definition, next => {
                next.durationMs = value;
            }),
        });
        $duration.classList.add("combat-presentation-small-number");
        const $interpolation = document.createElement("select");
        for (const value of ["smooth", "linear", "step"]) {
            $interpolation.appendChild(new Option(value, value));
        }
        $interpolation.value = definition.interpolation;
        $interpolation.addEventListener("change", () => {
            this.saveDefinitionChange(definition, next => {
                next.interpolation = $interpolation.value;
            });
        });
        $options.append(
            this.createDefinitionControl("Duration (ms)", $duration),
            this.createDefinitionControl("Interpolation", $interpolation));
        $details.appendChild($options);
        const timeline = this.appendSpriteEffectPreview($layout, definition);

        const $frames = document.createElement("fieldset");
        const $framesLegend = document.createElement("legend");
        $framesLegend.textContent = "Keyframes";
        $frames.appendChild($framesLegend);
        const $help = document.createElement("p");
        $help.className = "form-help";
        $help.textContent = "Offsets are normalized from 0 to 1. " +
            "Select View to inspect a frame, or drag its timeline marker " +
            "to adjust the timing. Properties below remain editable " +
            "numerically. The first and last frames are fixed.";
        $frames.appendChild($help);

        const saveFrames = mutate => {
            return this.saveDefinitionChange(definition, next => {
                mutate(next.keyframes);
            });
        };
        definition.keyframes.forEach((frame, index) => {
            const saveAndView = mutate => {
                const state = this.spriteEffectTimelineState;
                const previousProgress = state.progress;
                const previousIndex = state.selectedIndex;
                const previousOpen = new Set(disclosure.open);
                state.progress = frame.offset;
                state.selectedIndex = index;
                disclosure.open.add(index);
                if (saveFrames(mutate)) {
                    return true;
                }
                state.progress = previousProgress;
                state.selectedIndex = previousIndex;
                disclosure.open = previousOpen;
                return false;
            };
            const $frame = document.createElement("div");
            $frame.className = "combat-effect-keyframe";
            $frame.classList.toggle("is-selected",
                timeline.selectedIndex === index);
            const $details = document.createElement("details");
            $details.open = disclosure.open.has(index);
            const $heading = document.createElement("summary");
            $heading.className = "combat-effect-frame-heading";
            const $title = document.createElement("span");
            $title.className = "combat-effect-frame-toggle";
            $title.textContent = `Keyframe ${index + 1}`;
            const $actions = document.createElement("div");
            $actions.className = "combat-effect-frame-actions";
            const $properties = document.createElement("div");
            $properties.className = "combat-effect-frame-properties";
            $properties.id = `combat-effect-frame-${index}-properties`;
            $details.addEventListener("toggle", () => {
                if ($details.open) {
                    disclosure.open.add(index);
                } else {
                    disclosure.open.delete(index);
                }
            });
            const $view = document.createElement("button");
            $view.type = "button";
            $view.className = "combat-effect-view-frame";
            $view.textContent = "View";
            $view.title = "Show this keyframe in the preview";
            $view.addEventListener("click", () => timeline.select(index));
            const $offset = document.createElement("input");
            $offset.type = "number";
            $offset.min = "0";
            $offset.max = "1";
            $offset.step = "any";
            $offset.value = frame.offset;
            $offset.disabled = index === 0 ||
                index === definition.keyframes.length - 1;
            $offset.className = "combat-presentation-small-number";
            $offset.setAttribute("aria-label", `Keyframe ${index + 1} offset`);
            $offset.addEventListener("change", () => {
                const state = this.spriteEffectTimelineState;
                const previousProgress = state.progress;
                const previousIndex = state.selectedIndex;
                const offset = Number($offset.value);
                state.progress = offset;
                state.selectedIndex = index;
                if (!saveFrames(frames => {
                    frames[index].offset = offset;
                })) {
                    state.progress = previousProgress;
                    state.selectedIndex = previousIndex;
                    $offset.value = frame.offset;
                }
            });
            const $remove = document.createElement("button");
            $remove.type = "button";
            $remove.className = "combat-effect-remove";
            $remove.textContent = "×";
            $remove.title = "Remove this keyframe";
            $remove.disabled = definition.keyframes.length <= 2 ||
                index === 0 || index === definition.keyframes.length - 1;
            $remove.addEventListener("click", () => {
                const state = this.spriteEffectTimelineState;
                const previousIndex = state.selectedIndex;
                const previousProgress = state.progress;
                const previousOpen = new Set(disclosure.open);
                disclosure.open = new Set([...previousOpen]
                    .filter(frameIndex => frameIndex !== index)
                    .map(frameIndex => frameIndex > index
                        ? frameIndex - 1 : frameIndex));
                if (Number.isInteger(previousIndex)) {
                    state.selectedIndex = previousIndex > index
                        ? previousIndex - 1 : previousIndex === index
                            ? index - 1 : previousIndex;
                    const remaining = definition.keyframes.filter(
                        (_, frameIndex) => frameIndex !== index);
                    state.progress = remaining[state.selectedIndex].offset;
                    disclosure.open.add(state.selectedIndex);
                }
                if (!saveFrames(frames => frames.splice(index, 1))) {
                    disclosure.open = previousOpen;
                    state.selectedIndex = previousIndex;
                    state.progress = previousProgress;
                }
            });
            $heading.appendChild($title);
            $actions.append($view, $offset, $remove);
            $details.append($heading, $properties);
            $frame.append($details, $actions);

            for (const [property, value] of Object.entries(frame)) {
                if (property === "offset") {
                    continue;
                }
                const $row = document.createElement("div");
                $row.className = "combat-effect-property-row";
                const $label = document.createElement("label");
                $label.textContent = property;
                const $value = document.createElement("input");
                $value.type = "number";
                const limits = BattlePresentationSchema
                    .effectPropertyInputs[property] ?? {};
                $value.step = String(limits.step ?? "any");
                if (Number.isFinite(limits.minimum)) {
                    $value.min = String(limits.minimum);
                }
                if (Number.isFinite(limits.maximum)) {
                    $value.max = String(limits.maximum);
                }
                $value.required = true;
                $value.value = value;
                $value.setAttribute("aria-label", property);
                $value.addEventListener("change", () => {
                    if (!$value.checkValidity()) {
                        $value.reportValidity();
                        return;
                    }
                    if (!saveAndView(frames => {
                        frames[index][property] = Number($value.value);
                    })) {
                        $value.value = value;
                    }
                });
                const $delete = document.createElement("button");
                $delete.type = "button";
                $delete.textContent = "×";
                $delete.className = "combat-effect-remove";
                $delete.title = `Remove ${property}`;
                $delete.addEventListener("click", () => {
                    saveAndView(frames => delete frames[index][property]);
                });
                $row.append($label, $value, $delete);
                $properties.appendChild($row);
            }
            const remaining = BattlePresentationSchema.effectProperties
                .filter(property => !Object.hasOwn(frame, property));
            if (remaining.length) {
                const $add = document.createElement("select");
                $add.appendChild(new Option("+ Add property…", ""));
                for (const property of remaining) {
                    $add.appendChild(new Option(property, property));
                }
                $add.setAttribute("aria-label", "Add keyframe property");
                $add.addEventListener("change", () => {
                    const property = $add.value;
                    if (property) {
                        saveAndView(frames => {
                            frames[index][property] =
                                ["scaleX", "scaleY", "brightness",
                                    "contrast", "opacity"].includes(property)
                                    ? 1 : 0;
                        });
                    }
                });
                $properties.appendChild($add);
            }
            $frames.appendChild($frame);
        });
        $details.appendChild($frames);
    },

    initializeBattlePresentationDefaultControls() {
        this.renderWorldBattlePresentationDefaults();
    },

    renderWorldBattlePresentationDefaults() {
        const $host = document.getElementById(
            "worldBattlePresentationDefaults");
        if (!$host) {
            return;
        }
        $host.replaceChildren();
        const names = {
            basicAttackId: "Basic Attack Fallback",
            persuasionId: "Persuasion",
            escapeId: "Escape",
            battleStartId: "Battle Start",
            battleEndId: "Battle End",
            levelUpId: "Level Up",
            statAllocationId: "Stat Allocation",
        };
        for (const field of BattlePresentationSchema.defaults) {
            const $select = this.createBattleReferenceSelect(
                this.world.getBattlePresentationDefinitions(),
                this.world.battlePresentationDefaults[field], "None");
            $select.addEventListener("change", () => {
                const next = {
                    ...this.world.battlePresentationDefaults,
                    [field]: $select.value || null,
                };
                if (!this.world.setBattlePresentationDefaults(next)) {
                    this.renderWorldBattlePresentationDefaults();
                }
            });
            const $row = document.createElement("div");
            $row.className = "world-config-row";
            $row.appendChild(this.createDefinitionControl(
                names[field], $select));
            $host.appendChild($row);
        }
    },
});
