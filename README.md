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
