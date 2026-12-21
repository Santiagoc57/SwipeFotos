"""Exercise the Mac helper's eye measurements without a photo or a Vision model."""
from pathlib import Path
import subprocess

source = (Path(__file__).resolve().parents[1]/"native/media.swift").read_text()
geometry = source[source.index("func eyeOpening("):source.index("func focus(")]
checks = """
func measure(_ height: CGFloat, _ width: CGFloat = 40) -> Double? {
    let d = height/2, w = width/2
    let points = [CGPoint(x:-w,y:0), CGPoint(x:-w/2,y:d), CGPoint(x:w/2,y:d),
                  CGPoint(x:w,y:0), CGPoint(x:w/2,y:-d), CGPoint(x:-w/2,y:-d)]
    return eyeOpening(points.map { CGPoint(x:0.8*$0.x-0.6*$0.y, y:0.6*$0.x+0.8*$0.y) })
}
let shut = measure(3)!, wide = measure(12)!
precondition(eyesClosed(shut, shut) == true)
precondition(eyesClosed(wide, wide) == false)
precondition(eyesClosed(shut, wide) == nil)
precondition(eyesClosed(0.14, 0.12) == nil && eyesClosed(0.22, wide) == nil)
precondition(measure(2, 12) == nil && eyeOpening([]) == nil)
print("Synthetic open, closed, tilted, mixed and inconclusive eye geometry OK")
"""
subprocess.run(["swift", "-"], input="import CoreGraphics\nimport Foundation\n"+geometry+checks, text=True, check=True)
