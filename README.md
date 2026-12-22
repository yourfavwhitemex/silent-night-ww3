# Silent Night: World War III

A 32-bit pixel-art Santa sleigh flight game that runs in the browser. A MexGaming game.

Everything is in one file, `index.html`. No server, no libraries.

## Play

Open the GitHub Pages address on a phone or computer. The game asks for your location each time it opens. Say yes and the world is rebuilt from the real streets, buildings, water and hills around you, with your street names and your own house on the delivery list. Your exact spot stays on your device; map and weather requests use a rounded one. Without location, the night starts at the North Pole. Location only works over https.

| Key | Does |
|---|---|
| Mouse | Steer, climb, dive |
| W / S | Faster, slower |
| A / D | Bank hard, double-tap to dodge |
| Space | Drop a present |
| Shift | Boost |
| Q / E, R, X | Barrel roll, loop, dive |
| F | Decoy |
| 1 to 4 | Shield, slow time, repair, guidance |
| C / V / M | Camera, look behind, map |

## Change it

Edit the files in `src`, then run `python3 build.py` to rebuild `index.html`.

## Credits

- Real town maps: © OpenStreetMap contributors (ODbL), © OpenMapTiles, served by OpenFreeMap
- Hills: Terrain Tiles by Mapzen, with USGS 3DEP, SRTM and GMTED2010, NOAA ETOPO1, Copernicus EU-DEM and others
- Live weather: Open-Meteo (CC BY 4.0, free for non-commercial use)
- Holiday props: KayKit Holiday Bits by Kay Lousberg (CC0)
- Lightning: bolt method from Pixel Art Lightning Farm by Techartist (MIT)
- Frost wipe: after Universal Transition Shader by cashew-olddew (CC0)
- Lettering: VT323, Press Start 2P, Bungee and Black Ops One (SIL Open Font License)
