# Eric Makes

My maker portfolio at [ericmakes.dev](https://ericmakes.dev/). I’m Eric Gorokhovsky, a student in Glenbrook South’s Science and Engineering Learning Community.

## Running the site

Serve this directory at the root of a static HTTP server. There’s no build step. Projects live in `projects/` and class notes live in `notebook/`. Each article is a standalone HTML page. The older hash links are handled by `js/routes.js`.

## The animations

* `js/app.js` measures the actual letters, pictures and SVG paths on the page. The cursors use those positions to type, resize, trace drawings and place the photos.
* `js/deck.js` renders Gradient Deck and projects the part positions into the page so each cursor can follow its own part. The opening uses the model data from the assembly guide in `projects/gradient-deck/assembly.html` with the step descriptions omitted. If the design changes, update `assets/models/deck.json` with the same model.
* `js/story.js` runs the galleries, the adjustable wing and the controls for the particle animation from my previous site. That demo loads `js/gl.js` when you start it.

The content is readable with JavaScript disabled. Reduced motion skips the animated builds. The homepage falls back to a render of the console if WebGL is unavailable.

The site uses locally hosted Anton and Bricolage Grotesque. The font licenses are beside the font files. Three.js is in `js/vendor/` with its MIT license.

## Gradient Deck

The web editions of the five games live in `projects/gradient-deck/code/`. The player loads the checked-in `runtime.js` and `runtime.wasm`. Canvas draws the moving backgrounds in `scenery.js` behind the C++ artwork. Game actions send short sound cues to `audio.js`. The game picker uses silent recordings from this build. The two Skyloom replays in the write-up show the earlier handheld version.

To rebuild the player, put Emscripten on your PATH (tested with 7.0.5) and point the build at a checkout of Gradient Deck’s shared firmware. It reads the rasterizer, assets, tutorials, registry and preview backend from that folder. It writes only the two runtime files here.

```sh
firmware=../TeensyHandheld/deck/firmware
python3 projects/gradient-deck/build.py "$firmware"
```

To run the game tests with Clang, use the same firmware path. The tests use in-memory saves and check the game rules, including a search for a solution to each of the 12 optics puzzles.

```sh
clang++ -std=c++17 -O1 -g -fsanitize=address,undefined \
  -Iprojects/gradient-deck/code -I"$firmware/src" \
  tests/gradient-deck.cpp "$firmware/src/raster.cpp" "$firmware/src/deck_art.cpp" \
  -o /tmp/gradient-deck-tests
/tmp/gradient-deck-tests
```
