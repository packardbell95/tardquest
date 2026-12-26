"use strict";

// Authored behavior shared by the laboratory and its contact regressions.
const rebound = `if reverse then set reverse to false else set reverse to true end
if reverse then set faceX to x - 1 else set faceX to x + 1 end
face entity toward cell faceX y`;
const ballScripts = {
    events: {
        movePlan: {source: 'if reverse then set nextX to x - 1 else set nextX to x + 1 end return cell at nextX y'},
        rebound: {source: rebound},
        touch: {source: `${rebound}
trigger "collision"`},
        movementBlocked: {source: `${rebound}
if event obstruction is "terrain" then
    trigger "wallImpact"
    return
end
if actor exists and actor is tagged with "rollingHazard" then
    trigger "rebound" on actor
end
trigger "collision"`},
        pathUnavailable: {source: `${rebound} increment reversals by 1`},
        afterMove: {source: 'increment steps by 1'},
        wallImpact: {source: "increment impacts by 1"},
        collision: {source: 'increment contacts by 1 print "Boulding Ball contact: its script reverses direction."'},
    },
};
const markerScripts = {events: {
    movePlan: {source: 'return cell at 12 10'},
    afterMove: {source: 'increment steps by 1'},
}};
module.exports = {ballScripts, markerScripts};
