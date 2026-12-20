"""Regenerate the showcase's frame index after encoding affinity-flight.mp4.

Input is the six-second, 60 fps, single-stream AVC export with no B-frames
and a keyframe every eight frames. Unsupported files fail before writing.
"""
import json
import struct
from pathlib import Path

movie = Path(__file__).resolve().parents[1] / "affinity-website/assets/showcase/affinity-flight.mp4"
data = movie.read_bytes()
fps, gop = 60, 8


def box(tag):
    # Search only the header of this fast-start export, never the bitstream.
    pos = data.index(tag, 0, data.index(b"mdat") + 4)
    size = struct.unpack_from(">I", data, pos - 4)[0]
    return data[pos + 4:pos - 4 + size]


def table(tag):
    return [n for (n,) in struct.iter_unpack(">I", box(tag))]


_, fixed_size, count, *sizes = table(b"stsz")
keys = [i - 1 for i in table(b"stss")[2:]]
config = box(b"avcC")
offsets = [data.index(b"mdat") + 4]
for size in sizes:
    offsets.append(offsets[-1] + size)

if (fixed_size or count != len(sizes) or count != 6 * fps
        or keys != list(range(0, count, gop))
        or offsets[-1] != len(data)
        or not set(table(b"stco")[2:]).issubset(offsets)
        or b"ctts" in data[:offsets[0]]):
    raise ValueError("Unexpected frame order, keyframes or sample layout")

manifest = dict(codec="avc1." + config[1:4].hex(), description=list(config),
                offsets=offsets, gop=gop, fps=fps)
movie.with_suffix(".json").write_text(json.dumps(manifest, separators=(",", ":")) + "\n")
