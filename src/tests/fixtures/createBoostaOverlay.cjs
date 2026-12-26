"use strict";
// Original code-authored signal: three seconds, with the pulse at the midpoint.
const {spawnSync} = require("node:child_process"), path = require("node:path");
const output = path.resolve(__dirname, "../../assets/viewport-overlays/boosta.webm");
const result = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i",
    "color=c=0x152838:s=320x180:r=24:d=3", "-vf",
    "drawbox=x=10:y=10:w=300:h=160:color=0x42bbaa:t=4,drawtext=fontfile=/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf:text='BOOSTA!':fontcolor=white:fontsize=48:x=(w-tw)/2:y=(h-th)/2,drawbox=x=0:y=0:w=iw:h=ih:color=0x99ffbb@0.7:t=fill:enable='between(t,1.5,1.625)'",
    "-an", "-c:v", "libvpx-vp9", "-threads", "1", "-crf", "30", "-b:v", "0", "-y", output], {timeout: 30000});
if (result.error || result.status !== 0) throw result.error ?? new Error(result.stderr.toString());
console.log(output);
