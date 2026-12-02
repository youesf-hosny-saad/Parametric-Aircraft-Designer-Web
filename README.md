# Parametric Aircraft Designer Web - Version 5

A 3D parametric aircraft designer and preliminary flight-performance analysis desktop web application built with vanilla ES modules, Three.js, and Chart.js.

## Version 5 Highlights (VTOL ↔ Fixed-Wing Transition)
- **10 New VTOL ↔ Fixed-Wing Transition Aircraft (`Initial Model`, 20 presets total)**:
  - **Large / Military VTOL ↔ Fixed-Wing**:
    - **Bell Boeing V-22 Osprey** (`L=17.48 m, b=14.00 m, Rotor D=11.61 m`, twin wingtip tilting nacelles, H-tail, side sponsons).
    - **Lockheed Martin F-35B Lightning II** (`L=15.60 m, b=10.67 m`, STOVL dorsal Lift-Fan bay with hinged upper door, ventral duct, wing roll posts, 3-Bearing Swivel Nozzle).
    - **Bell V-280 Valor** (`L=15.40 m, b=15.20 m, Rotor D=10.67 m`, fixed rear nacelles with tilting forward proprotor gearboxes and upward V-tail).
    - **Leonardo AW609** (`L=13.40 m, b=11.70 m, Rotor D=7.92 m`, pressurized civil tiltrotor with T-tail).
    - **Bell XV-15** (`L=12.83 m, b=9.80 m, Rotor D=7.62 m`, forward-swept wing `-6.5°`, H-tail, experimental tiltrotor).
  - **Medium / Experimental Tilt-Wing**:
    - **Canadair CL-84 Dynavert** (`L=16.34 m, b=10.16 m`, twin 4.27 m 4-blade props tilting with wing + horizontal tail pitch-control rotor).
    - **LTV XC-142** (`L=17.71 m, b=20.57 m`, four interconnected 4.72 m turboprops tilting with high wing + tail pitch rotor).
  - **Small Hybrid VTOL Fixed-Wing Drones**:
    - **WingtraOne** (`L=0.72 m, b=1.25 m`, tailsitter flying wing + twin 0.42 m tractor rotors pitching `0°→90°` nose-up).
    - **Quantum Systems Trinity F90+** (`L=1.22 m, b=2.39 m`, T-tail tri-tiltrotor with twin wing tilting rotors + rear tilting rotor).
    - **DeltaQuad Pro / Baby Shark VTOL** (`L=1.38 m, b=2.35 m`, QuadPlane `4+1` with twin carbon lift booms, 4 vertical lift rotors, rear cruise pusher prop, and inverted V-tail).
- **Live Transition Articulation (`0° Cruise ↔ 90° Hover`)**: Quick toolbar controls (`CRUISE 0°`, `0°–95°` slider, `HOVER 90°`, `ANIMATE VTOL`) plus full parametric editing in `Rotor / VTOL`.
- **Versions 1–4 Preserved**: All 10 V4 presets (`F-16`, `F-35`, `Su-57`, `TB2`, `Akıncı`, `Kızılelma`, `S-100`, `MQ-8C`, `ASW 27`, `Nimbus-4`), 12 fuselage sections (`N=12`), `0–4` engines, transparent floor, `GLASS VIEW`, and `0%–90%` transparency.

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
- `src/geometry/` — Pure geometry & lofting (`math.js`, `section.js`, `fuselage.js`, `airfoil.js`, `planform.js`, `fairing.js`, `controlSurface.js`, `cockpit.js`, `inlet.js`, `engine.js`, `aircraft.js`)
- `src/scene/viewport.js` — Three.js renderer, `RoomEnvironment` PBR lighting, dynamic MATLAB-style 3D axes box with transparent floor, OrbitControls, camera presets
- `src/performance/` — Pure ISA atmosphere (`isa.js`), aerodynamic/propulsion performance (`aero.js`), and take-off/landing integrator (`takeoff.js`)
- `src/ui/` — Compact desktop controls (`fields.js`), 2D cross-section editor canvas (`section2d.js`), Design/Fly tabs (`panels.js`), status bar (`status.js`)
- `src/state/` — Default V3 fighter preset (`defaults.js`) and 60-step undo store (`store.js`)
- `src/io/` — JSON config save/load (`json.js`) and binary STL exporter (`stl.js`)

## Documented Assumptions (`[ASSUMPTION]`)
1. **Fuselage symmetry & `N=12` resampling**: Default sections initialize symmetrically (`Left Y = -Right Y`), while Left Y and Right Y remain independently editable. Default `N = 12` sections (`1 NOSE`, `5..8 COCKPIT`, `11 AFT BODY`, `12 ENGINE EXIT`) are resampled via PCHIP from the baseline 7-station fighter profile (`N=7` and `N=18` presets remain supported).
2. **Fuselage cross-section shapes & Pentagon construction**: `Pentagon` builds an elliptical upper arch (widest at `Section Z`) and straight chamfered lower sidewalls tapering to a flat bottom of width `Base width` (optional flat top via `Top width`). Additional shapes (`Ellipse`, `Rectangle`, `Diamond`, `Hexagon`) distribute `PTS` points evenly around the four quadrants through `(0, Upper Z)`, `(Right Y, Z)`, `(0, Lower Z)`, `(Left Y, Z)`.
3. **Role mapping for arbitrary `N`**: For `N=7`, `N=12`, and `N=18`, explicit role mappings are used. For other `N` (5–30), section `1` is `NOSE`, sections in normalized range `[0.40, 0.68]` are `COCKPIT`, `N-1` is `AFT BODY`, and `N` is `ENGINE EXIT`.
4. **Edit mode options**: In addition to `Cross Section`, `Edit mode` offers `Side Profile` and `Planform` labels in the mode selector.
5. **Wing / Tail Sweep, Taper, and Back Sweep**: `Sweep` defines leading-edge sweep and `Taper` defines `tipChord / rootChord` so default fighter presets match the cropped-delta silhouette and exact break chords (`HT = 2.90 m`, `VT = 2.52 m`). Editing `Back sweep` recomputes tip trailing-edge position and updates `Taper` (clamped to positive chord).
6. **Airfoil physical thickness**: `Thickness [m]` defines maximum physical airfoil thickness at the root (tapering proportionally with local chord unless overridden by an outboard break thickness), while the NACA 4-digit code specifies normalized camber and thickness distribution.
7. **Control surface clamping & animation**: `Y pos` / `Z pos` represent the inboard station; when a preset value exceeds the half-span (e.g., Aileron `Y pos = 13` on a `7 m` half-span), the surface is clamped silently to the outboard region of the wing/tail. `ANIMATE` oscillates sinusoidally between `MIN` and `MAX` about the true 3D hinge line; `STOP` resets deflection to `0°`.
8. **Wing / HT / VT Fairings**: Loft a smooth `smoothstep`-blended fillet from a biconvex lens profile at `(X, Y, Z)` of length `Inner L` and thickness `Inner Th.` out to the lifting surface's local airfoil section at `Outer Y Ext` (or `Outer Z Ext` for Vertical Tail).
9. **Twin Vertical Tail spacing**: `Distance [m]` is the lateral center-to-center spacing between the two vertical tail roots (`±Distance / 2`).
10. **Cockpit / Canopy**: Positioned centered over the `COCKPIT` fuselage sections, base edges sit on the fuselage skin at `± EDGE WIDTH * halfWidth(x)`, peaking at fractional position `BULB POS.` with height `BULB` and rear tangency exponent controlled by `END PULL`.
11. **Air Inlet**: Modular builder registry supporting `side` (mirrored superellipse fuselage-side scoops) and `chin` (centered belly scoop) with swept lip and recessed dark throat.
12. **Multi-Engine Count & Placement**: Supports `1..4` engines (`1` center, `2` symmetric pair `±yOffset`, `3` symmetric pair + center tail/dorsal engine, `4` inner `±yOffset` + outer `±(yOffset + outerSpacing)` with automatic wing-sweep stagger when wing-mounted). Changing engine count scales `seaLevelThrustN` / `seaLevelPowerW` proportionally from the baseline total thrust (`110 kN` twin default = `55 kN` per engine).
13. **Fly Tab Performance**: Uses ISA up to 20 km (`L = -0.0065 K/m` below 11 km, isothermal above), jet density-power lapse (`m = 0.70` turbojet, `m = 0.85` turbofan), Gagg-Farrar piston-prop lapse (`eta_p = 0.80`), numerical time-stepped take-off integration to `1.1 Vs` + rotation/transition/climb to `15 m`, and `1.3 Vs` approach + flare + braking landing roll.
14. **Transparent Floor, Glass View & Transparency Slider (V3)**: The 3D axes box floor uses `opacity = 0.04, depthWrite = false, renderOrder = -10` (and back walls `opacity = 0.28, depthWrite = false`) so the aircraft is never hidden when viewed from underneath. `GLASS VIEW` activates a high-reflectivity clearcoat finish (`clearcoat = 1.0, roughness = 0.08`) defaulting to `65%` transparency (`opacity = 0.35`), and the transparency slider adjusts opacity smoothly between `1.0` (`0%`) and `0.1` (`90%`).
