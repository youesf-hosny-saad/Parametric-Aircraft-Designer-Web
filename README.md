# Parametric Aircraft Designer Web

A 3D parametric fighter aircraft designer and preliminary flight-performance analysis desktop web application built with vanilla ES modules, Three.js, and Chart.js.

## Coordinate Convention & Units
- **X**: Nose (`X = 0`) to tail (`+X` aft) [meters]
- **Y**: Spanwise (`+Y` starboard/right, `-Y` port/left) [meters]
- **Z**: Vertical (`+Z` up, `THREE.Object3D.DEFAULT_UP = (0, 0, 1)`) [meters]
- **Angles**: Degrees

## Run & Build
1. Install dependencies:
   ```bash
   npm install
   ```
2. Start development server on port 3000:
   ```bash
   npm run dev
   ```
3. Build for production:
   ```bash
   npm run build
   ```
4. Run unit tests:
   ```bash
   npx --yes tsx --test tests/*.test.ts
   ```

## Architecture
- `src/geometry/` — Pure geometry & lofting (`math.js`, `section.js`, `fuselage.js`, `airfoil.js`, `planform.js`, `fairing.js`, `controlSurface.js`, `cockpit.js`, `inlet.js`, `aircraft.js`)
- `src/scene/viewport.js` — Three.js renderer, `RoomEnvironment` PBR lighting, dynamic MATLAB-style 3D axes box, OrbitControls, camera presets
- `src/performance/` — Pure ISA atmosphere (`isa.js`), aerodynamic/propulsion performance (`aero.js`), and take-off/landing integrator (`takeoff.js`)
- `src/ui/` — Compact desktop controls (`fields.js`), 2D cross-section editor canvas (`section2d.js`), Design/Fly tabs (`panels.js`), status bar (`status.js`)
- `src/state/` — Default fighter preset (`defaults.js`) and 60-step undo store (`store.js`)
- `src/io/` — JSON config save/load (`json.js`) and binary STL exporter (`stl.js`)

## Documented Assumptions (`[ASSUMPTION]`)
1. **Fuselage symmetry & section 3 default**: Default sections initialize symmetrically (`Left Y = -Right Y`), while Left Y and Right Y remain independently editable. Default Section 3 (`X = 6`) uses interpolated fighter mid-body dimensions (`Z = 0.00, Upper Z = 0.95, Lower Z = -0.90, Right Y = 1.40`).
2. **Fuselage cross-section shapes & Pentagon construction**: `Pentagon` builds an elliptical upper arch (widest at `Section Z`) and straight chamfered lower sidewalls tapering to a flat bottom of width `Base width` (optional flat top via `Top width`). Additional shapes (`Ellipse`, `Rectangle`, `Diamond`, `Hexagon`) distribute `PTS` points evenly around the four quadrants through `(0, Upper Z)`, `(Right Y, Z)`, `(0, Lower Z)`, `(Left Y, Z)`.
3. **Role mapping for arbitrary `N`**: For `N=7` and `N=18`, exact prompt role mappings are used. For other `N` (5–30), section `1` is `NOSE`, sections in normalized range `[0.40, 0.68]` are `COCKPIT`, `N-1` is `AFT BODY`, and `N` is `ENGINE EXIT`.
4. **Edit mode options**: In addition to `Cross Section`, `Edit mode` offers `Side Profile` and `Planform` labels in the mode selector.
5. **Wing / Tail Sweep, Taper, and Back Sweep**: `Sweep` defines leading-edge sweep and `Taper` defines `tipChord / rootChord` so default fighter presets match the cropped-delta silhouette and exact break chords (`HT = 2.90 m`, `VT = 2.52 m`). Editing `Back sweep` recomputes tip trailing-edge position and updates `Taper` (clamped to positive chord).
6. **Airfoil physical thickness**: `Thickness [m]` defines maximum physical airfoil thickness at the root (tapering proportionally with local chord unless overridden by an outboard break thickness), while the NACA 4-digit code specifies normalized camber and thickness distribution.
7. **Control surface clamping & animation**: `Y pos` / `Z pos` represent the inboard station; when a preset value exceeds the half-span (e.g., Aileron `Y pos = 13` on a `7 m` half-span), the surface is clamped silently to the outboard region of the wing/tail. `ANIMATE` oscillates sinusoidally between `MIN` and `MAX` about the true 3D hinge line; `STOP` resets deflection to `0°`.
8. **Wing / HT / VT Fairings**: Loft a smooth `smoothstep`-blended fillet from a biconvex lens profile at `(X, Y, Z)` of length `Inner L` and thickness `Inner Th.` out to the lifting surface's local airfoil section at `Outer Y Ext` (or `Outer Z Ext` for Vertical Tail).
9. **Twin Vertical Tail spacing**: `Distance [m]` is the lateral center-to-center spacing between the two vertical tail roots (`±Distance / 2`).
10. **Cockpit / Canopy**: Positioned centered over the `COCKPIT` fuselage sections, base edges sit on the fuselage skin at `± EDGE WIDTH * halfWidth(x)`, peaking at fractional position `BULB POS.` with height `BULB` and rear tangency exponent controlled by `END PULL`.
11. **Air Inlet**: Modular builder registry supporting `side` (mirrored superellipse fuselage-side scoops) and `chin` (centered belly scoop) with swept lip and recessed dark throat.
12. **Fly Tab Performance**: Uses ISA up to 20 km (`L = -0.0065 K/m` below 11 km, isothermal above), jet density-power lapse (`m = 0.70` turbojet, `m = 0.85` turbofan), Gagg-Farrar piston-prop lapse (`eta_p = 0.80`), numerical time-stepped take-off integration to `1.1 Vs` + rotation/transition/climb to `15 m`, and `1.3 Vs` approach + flare + braking landing roll.
