# Eric Makes

My maker portfolio at [ericmakes.dev](https://ericmakes.dev/). I’m Eric Gorokhovsky, a student in Glenbrook South’s Science and Engineering Learning Community.

## Running the site

Serve this directory at the root of a static HTTP server. There’s no build step. Projects live in `projects/` and class notes live in `notebook/`. Each article is a standalone HTML page. The older hash links are handled by `js/routes.js`.

With Playwright and its Chromium browser installed, run `node tests/portfolio.cjs http://127.0.0.1:4173` against the running site. The checks cover reverse scrolling, project and notebook entrances, the Penny Hockey budget, the public code viewer, reloads and motion controls.

## The animations

* `js/app.js` measures the actual letters, pictures and SVG paths on the page. The cursors use those positions to type, resize, trace drawings and place the photos.
* Each item in the opening links to its project. The project index fits on one screen and leads into the animated walkthroughs. Each edit starts when its content comes into view and finishes even if you stop scrolling. Scrolling back up past it runs the same motion in reverse. Project and notebook introductions play once when the page opens. The page waits until the reader approaches Gradient Deck before loading its 3D model.
* `js/deck.js` runs in a worker. It renders Gradient Deck and projects each part’s position back to the page for the cursors. If the CAD changes, copy the updated model data from the assembly guide to `assets/models/deck.json` and run `node scripts/prepare-deck.mjs` to bake its outlines.
* `js/progress.js` updates the reading progress and starts a reload at the top. Links to specific sections still open at their anchors.
* `js/story.js` runs the photo galleries and creates the embedded Autodesk viewer on demand. The Download CAD button uses the original share's export menu.
* `js/wind.js` draws the airflow on the tunnel photo and the adjustable wing diagram. The streamlines and force arrows illustrate how flow changes with angle of attack. They aren't experimental measurements.

After changing scripts, styles or artwork, run `node scripts/version-assets.mjs` and include the updated references in the same commit. This keeps cached files from different releases from getting mixed together.

The content is readable with JavaScript disabled. With reduced motion enabled, the page starts fully built. Play animations beside the progress bar turns cursors on for the current tab. Stop animations restores the finished page. The homepage falls back to a render of the console if WebGL is unavailable.

The footer links to my public GitHub profile. [Site code](https://ericmakes.dev/source/) reads the same public scripts, styles and homepage served to visitors.

The site uses locally hosted Anton and Bricolage Grotesque. The font licenses are beside the font files. Three.js is in `js/vendor/` with its MIT license.

## Gradient Deck

The web editions of the five games live in `projects/gradient-deck/code/`. The player loads the checked-in `runtime.js` and `runtime.wasm`. Canvas draws the moving backgrounds in `scenery.js` behind the C++ artwork. Game actions send short sound cues to `audio.js`. The game picker uses silent recordings from this build. Selecting a title starts the game immediately. Open Controls and select How to play for the tutorial. The two Skyloom replays in the write-up show the earlier handheld version.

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
