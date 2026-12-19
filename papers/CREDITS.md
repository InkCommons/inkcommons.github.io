# Third-party data in the notebook atlas

## World map (`papers/world.svg`)

- **Source:** Natural Earth, 1:110m Physical Vectors, Land (`ne_110m_land`), file `geojson/ne_110m_land.geojson`
- **Version:** 5.1.2, repository `nvkelso/natural-earth-vector` at commit `f1890d9f152c896d250a77557a5751a93d494776`
- **SHA-256 of the source file:** `9e0729ee253ca7d7a5c4ae9395fb1902264c5377c52e224d13dd85010e2835d9`
- **Licence:** public domain. Natural Earth's terms of use say that all its vector and raster data are in the public domain and can be used in any way, including commercially, with no permission needed (<https://www.naturalearthdata.com/about/terms-of-use/>). Credit is optional; we give it here.
- **Changes:** Antarctica removed; Natural Earth projection; simplified; redrawn as seeded pen strokes with simulated pressure, and hatched. `papers/build/world-map.mjs` writes the file (`just world-map`). It checks the SHA-256 above first, and two runs give the same bytes.
