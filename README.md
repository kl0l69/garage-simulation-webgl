# 🚗 Smart Garage: a car park simulation in WebGL

Computer Graphics final project. A small parking garage where cars come in from the street, wait at the barrier, park in a free bay, and later back out and leave through the exit.

Everything is drawn with raw WebGL 2. There is no three.js, no build step and no dependencies, the whole thing is plain JavaScript modules and GLSL.

![Cars driving into the garage](screenshots/demo-enter.gif)

## 📋 What the simulation does

- Cars arrive from the street in single file and stop in front of the entry barrier.
- The barrier lifts, the car drives in and turns into the nearest free bay.
- After a while the car reverses out of the bay, drives along the aisle and leaves through the exit barrier.
- Only one car moves inside the garage at a time, so the aisle is never blocked and cars never drive through each other.
- The panel in the corner counts free bays, cars inside, cars parked, cars waiting, and how many have left.
- 12 bays, each one numbered and painted on the floor.

![A car backing out of its bay and leaving](screenshots/demo-exit.gif)

## 🕹️ Controls

| Action | What it does |
| --- | --- |
| Drag with the mouse | Orbit the camera around the garage |
| Scroll | Zoom in and out |
| Overview / Entrance / Aisle / Top | Jump to a preset camera |
| Pause | Stop and resume the simulation |
| 1× speed | Cycle between 1×, 2× and 4× |
| Send a car | Spawn a car right away instead of waiting |
| Auto orbit | Circle the garage slowly |
| Shadows | Turn the shadow pass on and off |

## 🚀 Running it

The project uses ES modules, so it has to be served over http. Opening `index.html` straight from the file system will not work, Chrome blocks module loading from `file://`.

```bash
cd garage-simulation-webgl
python3 -m http.server 8000
```

Then open <http://localhost:8000>. If you have Node installed, `npx serve` in the same folder does the same job.

You need a browser with WebGL 2 (Chrome, Edge, Firefox, or Safari 15 and newer). Nothing to install, nothing to compile.

## 🖼️ Screenshots

| | |
| --- | --- |
| ![Overview](screenshots/overview.png) | ![Entrance](screenshots/entrance.png) |
| Overview of the whole garage | Looking in through the entry barrier |
| ![Aisle](screenshots/aisle.png) | ![Top](screenshots/top.png) |
| Inside the aisle | Top view with the bay numbers |

## 🧱 How the renderer works

Every frame is drawn in four passes.

1. **Shadow pass.** The scene is drawn from the sun's point of view into a 2048 × 2048 depth texture.
2. **Sky.** A single triangle that covers the screen, coloured with a vertical gradient and a warm band near the horizon.
3. **Lit pass.** Ground, floor, walls, barriers and cars, with the shadow map, the sun and the ambient term.
4. **Unlit pass.** Painted markings, lamp heads, headlights, the sign and the bay numbers. These are drawn without lighting so they stay readable, and the numbers are blended on top with a polygon offset so they never flicker against the floor.

The three shader programs live in `js/shaders.js` so the passes can be compared side by side.

### 💡 Lighting

One directional light and a cheap ambient term, Blinn-Phong for the highlight.

```glsl
vec3 ambient = mix(uGroundColor, uSkyColor, 0.5 + 0.5 * N.y);
vec3 color   = base * (ambient + uSunColor * nDotL * shadow);
color       += uSunColor * specular * shadow;
```

The ambient is hemispherical: surfaces facing up pick up the sky colour, surfaces facing down pick up the bounce colour off the ground. It costs two lines and stops the underside of the cars from going flat black. On top of that there is distance fog that fades the far ground into the sky colour, so the edge of the ground plane is not visible.

### 🌑 Shadows

The sun uses an orthographic projection because sunlight is parallel. Three things keep the shadow map clean:

- **Front faces are culled during the shadow pass**, so the depth that gets stored belongs to the back of each solid. A wall can then never shadow itself.
- **Vertices are pushed along their normal** before projecting, which fixes the acne on surfaces that are almost parallel to the light.
- **A slope scaled bias** in the lookup, plus a 3 × 3 percentage closer filter, which softens the edge instead of leaving hard jagged pixels.

### 📦 Geometry

`js/builder.js` collects boxes, cylinders, flat quads and polygons into one big vertex buffer instead of drawing each object separately. Every vertex carries its own colour, so a whole material (the walls, all the painted lines, all the bay numbers) is a single draw call and the scene has no per object materials at all.

The whole garage shell is one mesh. The 12 bay numbers are another, sampled from one small atlas texture. Each car is two meshes (body and lights) plus the shared wheel mesh drawn four times with its own rotation.

### 🎨 Textures

There are no image files in the project. Asphalt, concrete and the number atlas are all painted onto a 2D canvas at start up and uploaded as textures, with mipmaps and repeat wrapping. The uv coordinates on the boxes are in metres, so the asphalt tiles at a constant scale no matter how big the surface is.

### 🚙 The cars

Each car is about twenty boxes and two cylinders: lower body, cabin, roof, windscreen, rear window, side windows, bonnet, boot, bumpers, grille, mirrors, number plate, exhaust. The wheels are one shared mesh with a tyre, a rim and five spokes, drawn four times per car with its own spin angle, so you can see them turning when the car moves.

The lights are a separate unlit mesh. They are drawn without lighting so they stay bright even in shadow, which is what makes them read as lamps instead of painted plastic.

### 🛣️ Routes

Cars do not follow free curves. A route is a list of straight lines and circular arcs, and the car is positioned by distance along the route. That gives an exact length, so a car can hold a constant speed and stop exactly where the bay starts, and the heading comes from the tangent of the current piece.

Parking is one quarter circle with a 3.5 m radius, which lines the car up perfectly with the painted lines every time:

```js
path.line([LAYOUT.spawnX, 0], [bay.turnX, 0]);       // street and aisle
path.arc([bay.turnX, bay.bayZ], 3.5, ...);           // swing into the bay
path.line([bay.x, bay.bayZ], [bay.x, bay.parkedZ]);  // the last couple of metres
```

Leaving uses the same route backwards. That is why the car backs out nose first toward the wall and ends up in the aisle already pointing the right way, exactly like a real car leaving a perpendicular bay.

### 🚦 Traffic rules

Each car is a small state machine: `approach → waitEntry → driveIn → parked → reverse → toExit → done`.

Two rules keep them apart:

- **A queue.** Cars on the street are sorted by how far along they are, and each one is not allowed to pass the car in front minus a 7 m gap.
- **One mover.** A single car may be manoeuvring inside the garage at a time. The claim is made once per frame, before any car moves, and cars that are leaving get priority over cars waiting to come in. Doing it in a fixed order matters: without it the oldest car could be starved forever by newer ones grabbing the aisle first.

Speeds are not constant. Each car brakes for the corner, brakes again for its stopping point using `v = √(2·a·d)`, and the barrier takes about a second to lift, so a car that arrives too early waits for it.

### 🎥 Camera

An orbit camera with damping: the buttons set a target angle and distance, and the camera eases towards it instead of jumping. Dragging the mouse writes straight into the goal values.

### 🗂️ Files

```
garage-simulation-webgl/
├── index.html            page and the interface markup
├── css/style.css         the floating panels
├── js/
│   ├── main.js           context, render loop, the four passes
│   ├── math.js           matrices, vectors, easing, seeded random
│   ├── gl.js             shader compilation, buffers, shadow framebuffer
│   ├── shaders.js        all the GLSL
│   ├── builder.js        turns boxes and cylinders into one vertex buffer
│   ├── textures.js       asphalt, concrete and the number atlas
│   ├── layout.js         every measurement of the garage in one place
│   ├── garage.js         the building, barriers, booth, lamps, markings
│   ├── car.js            the car model and its wheels
│   ├── path.js           routes made of lines and arcs
│   ├── traffic.js        the car state machine and the queue
│   ├── camera.js         orbit camera and the presets
│   └── hud.js            the counter panel and the buttons
└── screenshots/          the gifs and stills in this readme
```

### 🎬 Recording the gifs

The page accepts `?demo=1`, which stops the animation loop and exposes `garageApp.simulateTo(seconds)`. The recorder steps the simulation frame by frame and takes a screenshot each time, so the gifs always show the same run. The traffic uses a seeded random generator for the same reason. `?view=top` picks the starting camera.

### 🧪 What I checked

- Runs in Chrome with WebGL 2 and no console errors.
- Steady 60 fps with 12 bays and up to 16 cars on screen.
- The car never overlaps the barrier arm, and two cars never occupy the aisle at the same time.
- Resizing the window keeps the aspect ratio right.

### 🔭 If I had more time

- A second floor with a ramp, and a camera that follows one car from the street to its bay.
- Realistic car shapes instead of boxes, or a loaded model.
- Pedestrians, and the barrier reacting to them.
- Night mode with the lamp heads actually lighting the floor.
