"""Build the web player from the project firmware and the web edition of each game.

Run with the path to the Gradient Deck firmware folder. The firmware supplies
the rasterizer, type, covers, input bridge and original tutorial animations.
"""
from pathlib import Path
import argparse
import subprocess
import tempfile


def build():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("firmware", type=Path)
    parser.add_argument("--compiler", default="em++")
    args = parser.parse_args()
    project = Path(__file__).resolve().parent
    firmware = args.firmware.resolve()
    shared = firmware / "src"
    cpp = [shared / f"{name}.cpp" for name in ("raster", "deck_art", "tutorial", "game_registry")]
    cpp.extend(project / "code" / f"{name}.cpp" for name in ("shell", "game1", "game2", "game3", "game4", "game5"))
    cpp.append(firmware / "tools" / "preview_backend.cpp")
    with tempfile.TemporaryDirectory(dir=project) as output:
        subprocess.run([
            args.compiler, "-std=gnu++17", "-O2", "--no-entry", "-sENVIRONMENT=web",
            "-sMODULARIZE=1", "-sEXPORT_NAME=loadGradientDeck", "-sFILESYSTEM=0",
            "-sEXPORTED_RUNTIME_METHODS=HEAPU16,UTF8ToString", "-I", shared,
            *cpp, "-o", "runtime.js"
        ], cwd=output, check=True)
        for name in ("runtime.wasm", "runtime.js"):
            artifact = Path(output) / name
            artifact.chmod(0o644)
            artifact.replace(project / name)


if __name__ == "__main__":
    build()
