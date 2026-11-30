# Interactive route map

This is the source of the map on the contact page. The built files are in `contactus/routemap/`. Do not edit those files by hand: every build replaces that folder.

## Update the map

You need Node 22 or newer. Run these in `docs/routemap/`:

```sh
npm ci
npm run dev     # preview while you work
npm run build   # build into contactus/routemap/
```

The build writes the new file names into `contactus/routemap/index.html`. Commit the source and everything in `contactus/routemap/`, including deleted files.

- Places are in `src/data/nodes.ts`. Roads and distances are in `src/data/edges.ts`.
- The contact page shows the map in an iframe, with `?embed=1`.

## When the map cannot load

People see a picture of the map and a text list of routes. The build makes the list from the map data.

The picture is `public/route-map.webp`. If places, roads, distances or icons change, make it again (needs Google Chrome):

```sh
npm run build
npm run image   # check the new picture for overlapping labels
npm run build
```

Some distance labels in the picture are moved by hand. Their positions are in `scripts/fallback-image.mjs`.
