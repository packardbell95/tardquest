"use strict";

const BAStardExamples = [
    {
        title: "Persistent state and isolated parameters",
        functions: `function boost amount
    increment amount by 5
    return amount
end

function readOwnerAmount
    return amount
end

function inspectOwner amount
    return readOwnerAmount
end`,
        handler: `increment visits
set amount to 100
call boost 2 into boosted
call inspectOwner 7 into observed

temporary recipient
set recipient to @player

print "Visit {{ visits }}: Hello, {{ @player name }}."
print "Helper result: {{ boosted }}; owner amount: {{ amount }}."
print "A called helper reads owner amount {{ observed }}."
log info "Run again to increment visits; unload and reload to clear recipient."
return visits`,
    },
    {
        title: "Loop ceilings and numeric operators",
        functions: "",
        handler: `set steps to 0
loop 2 times
    loop 8 times
        increment steps
    end
    increment steps by 10
end

set flags to 1 << 3 | 1
if flags & 8 is not 0 then
    print "The flag is set."
end

print "Steps: {{ steps }}; power: {{ 2 ** 3 ** 2 }}."
print "Floor division: {{ -7 // 3 }}; modulo: {{ -7 mod 3 }}."
log debug "The harness permits three iterations per loop."
return steps`,
    },
    {
        title: "Scoped arguments and string interpolation",
        functions: `function describe participant title
    if exists participant then
        return title
    end
    return "Nobody is here"
end`,
        handler: `set world variable name to "Crypt explorer"
call describe @player world variable name into title
print "{{ title }}: {{ @player name }}"

set participant to @player
set name to "Local title"
call describe participant name into title

print """
    {{ title }}
      Missing state renders as {{ absent }}.
      Missing state adds as {{ 1 + absent }}.
    """
return title`,
    },
    {
        title: "Temporary weather through cell particles",
        description: "Consecutive non-suspending set cell commands execute " +
            "synchronously, normally before the browser renders again, so " +
            "environment batching is unnecessary. A wait intentionally lets " +
            "the intermediate weather state render. apply entity light and " +
            "apply entity fog are dynamic effects attached to an entity; " +
            "set cell lighting, set cell fog, and set/clear cell particle " +
            "commands directly mutate one map cell's persistent runtime " +
            "environment state.",
        functions: "",
        handler: `set cell particle density at 10 8 to 1
set cell particles color 10 8 0.6 0.8 1
set cell particles vertical speed 10 8 3
wait 5000 milliseconds
clear cell particles 10 8
return "particles cleared"`,
    },
    {
        title: "Stationary entity Act and sound propagation",
        description: "Use this as an entity's Act handler. Act runs after the " +
            "existing movement phase whenever the entity gets an opportunity " +
            "to act, even when it has no movement behavior. Environment mode " +
            "routes emitted sound through open map space; Direct mode sends it " +
            "straight toward listeners and applies Wall transmission. Use " +
            "play sound instead when playback should be non-spatial.",
        functions: "",
        handler: `emit sound "hauntingWail"
return "sound emitted"`,
    },
];

if (typeof module !== "undefined" && module.exports) {
    module.exports = BAStardExamples;
}
