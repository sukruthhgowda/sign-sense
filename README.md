# Sign Sense

[Open Sign Sense](https://sign-sense.vercel.app/) | [Translation workspace](https://sign-sense.vercel.app/workspace)

Sign Sense converts trained hand poses and movements into text and speech in the browser. The included library has 40 static signs and 4 motion signs. Open the workspace and enable the camera to translate, or explore the sign guide first.

The workspace includes training, practice, voice selection, fullscreen subtitles, a session dashboard and customizable tracking colors.

## Local setup

Use Node.js 22.12 or newer. Run `npm ci` followed by `npm run dev`. Run `npm test` to check recognition and interface behavior.

## Static Vercel build

Run `npm run build` followed by `node render-vercel.mjs`. Publish the generated `vercel-release/sign-sense` directory with clean URLs enabled. The bundled library lives in `src/signsense-data.json`. Browser-only edits are separate.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```

## Deploy a shared sign library

The shared file includes the trained SignSense vocabulary. Only include labels, numeric hand samples and weights you have permission to distribute. Anyone who can load the site can access the bundled library.

1. Open /workspace and start the camera. For a motion sign, record one movement per take and hold the final pose. Try three takes at different speeds. Each take updates the matcher automatically.
2. For static signs, choose **Train static model** after the last sample change. Wait for training to finish.
3. On localhost choose **Sign library → Publish signs** to update the project directly. Alternatively choose **Sign library → Export**. Replace src/signsense-data.json with the approved export. Keep the filename unchanged.
4. Run npm test and npm run build. Deploy the rebuilt project and check /workspace in a fresh browser profile. Start the camera and try the signs without importing or training.

Shared signs open by default. Sign library → Active library also offers Original browser signs when available. Changes to the shared copy are saved separately under My edits. Local edits stay in that browser until you publish and rebuild.

