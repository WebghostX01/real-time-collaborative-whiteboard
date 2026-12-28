# Inkroom

**A real-time collaborative whiteboard. Draw together, see each other's cursors live.**

> 🚧 **In active development.** The single-player whiteboard is complete; real-time multiplayer is next.
> Live demo and demo GIF coming once it's deployed.

<!-- TODO: live link here -->
<!-- TODO: GIF of two windows drawing together with live cursors -->

## Features

**Working now**

- ✍️ **Ink that feels like ink.** Strokes thicken under pressure or when you draw slowly, and thin out on quick flicks. Real stylus pressure is used when available; otherwise it's simulated from speed.
- 🔷 **Shapes and text.** Rectangles, ellipses, lines and multi-line text. Hold **Shift** for squares, circles and 15° line snapping, **Alt** to draw from the centre.
- 🖱️ **Select, move and resize.** Selection box, Shift+click, Ctrl+A. Eight resize handles, proportional resizing, flipping past an edge (even pen strokes mirror), endpoint grips for lines.
- ↩️ **Undo and redo for everything.** Group moves, resizes and held-down nudges are each one step. Deleted shapes come back at their original depth. Clearing the board needs no "Are you sure?", just an Undo button.
- 💾 **Nothing lost on refresh.** The board is saved locally after each burst of changes, and saved data is validated shape by shape, so a corrupted save can't crash the app.
- ⌨️ **Keyboard first.** Every tool and colour has a shortcut, arrow keys nudge, and shortcuts stay quiet while you type.
- 📱 **Mouse, trackpad, touch and stylus.** One pointer-event code path for all of them, with bigger grab areas for fingers and a thumb-friendly toolbar on phones.
- ♿ **Accessible toolbar.** Labelled buttons, pressed states, visible focus rings.

**Coming next**

- Real-time sync between everyone on the same board URL
- Live cursors and an avatar row showing who's here
- Boards saved to MongoDB and shareable by link
- Export to PNG

## Tech stack

| Layer | Tools |
|---|---|
| Frontend | React 19, TypeScript, Tailwind CSS v4, Vite |
| Drawing | SVG, [perfect-freehand](https://github.com/steveruizok/perfect-freehand) |
| Realtime *(planned)* | Node, Express, Socket.IO |
| Database *(planned)* | MongoDB Atlas, Mongoose |
| Testing | Vitest |
| Hosting *(planned)* | Netlify or Vercel (frontend), Render (socket server) |

## How it works

The rule for the whole build: **shapes are data, and the screen is just a picture of that data.**

A board is a list of shapes. Every change, whether you draw, move, resize or delete, is an action that goes through a single reducer. Components only render what's in that list. Undo, sync, saving and export all build on that one idea.

### Architecture (planned)

```
 Browser A ──┐                          ┌── Browser B
 (React)     │   Socket.IO events       │   (React)
             ├──► Node + Socket.IO ◄────┤
             │    one room per board    │
             │           │              │
             │           ▼              │
             │       MongoDB            │
             │   (debounced saves)      │
```

1. The browser applies a change locally first, so drawing feels instant.
2. The change goes to the socket server as an event.
3. The server sends it to everyone else in the same room.
4. The server saves the board to MongoDB so it survives a refresh or restart.

### Socket events (planned)

| Event | Direction | Payload | When |
|---|---|---|---|
| `board:join` | client → server | boardId, user | Board page loads |
| `board:state` | server → client | shapes | Reply to join, and after a reconnect |
| `shape:add` | both ways | shape | A shape is committed |
| `shape:update` | both ways | id, changes, updatedAt | Move, resize, edit text |
| `shape:delete` | both ways | id | Delete, or undo of an add |
| `board:clear` | both ways | none | Clear board |
| `cursor:move` | both ways | userId, x, y | Pointer moves, throttled to ~50 ms |
| `presence:update` | server → client | users in the room | Someone joins or leaves |

The client's reducer actions already use these exact names, so a change from another user will go through the same code path as your own.

## Decisions and trade-offs

- **SVG over canvas.** Each shape is its own element, so styling and rendering stay declarative in React. It's comfortably fast for the hundreds of shapes a whiteboard holds.
- **perfect-freehand for ink, instead of writing my own.** Stroke outline maths is a solved problem. Using a small, focused library left my time for the parts that make this project interesting: the sync layer and the interaction design.
- **Hit testing with geometry, not the DOM.** Clicks are tested against each shape's maths. That gives thin lines a forgiving grab area, lets a stroke win over the empty inside of a hollow shape, and powers the selection box. It's all pure functions with unit tests.
- **Undo by inverse operations, not board snapshots.** Each change is recorded with its opposite (add ↔ delete, "move here" ↔ "move back"), and undo applies the opposite as an ordinary action. Restoring a snapshot would also wipe out other people's work in multiplayer. Inverses only touch your own changes, and they sync like any other event.
- **Validation lives in `shared/`.** The same `isShape` check that guards saved boards today will guard every incoming socket event on the server.
- **Preview while dragging, commit on release.** Moves and resizes only change what's on screen until you let go. Then each shape gets one `shape:update`. That keeps undo history clean and will keep network traffic small.
- **Shared types between client and server.** `shared/types.ts` defines `Shape` once, and both sides import it, so they can never disagree on what an event looks like.
- **Stroke width stays constant when resizing.** Resizing changes size, and the width buttons change weight, the same as Figma's and Excalidraw's defaults.
- *(Coming)* **Last-write-wins vs CRDTs.** Simple and predictable for a few users per board. Swapping in Yjs is on the roadmap.

## Run it locally

You need Node 22 or newer.

```bash
git clone https://github.com/WebghostX01/real-time-collaborative-whiteboard.git
cd real-time-collaborative-whiteboard/client
npm install
npm run dev
```

Then open the URL Vite prints. To try it on your phone, run `npm run dev -- --host` and open the "Network" URL on the same Wi-Fi.

### Scripts (in `client/`)

| Command | What it does |
|---|---|
| `npm run dev` | Start the dev server |
| `npm test` | Run the test suite once |
| `npm run test:watch` | Re-run tests as you edit |
| `npm run build` | Type-check and build for production |
| `npm run lint` | Lint with oxlint |

## Project structure

```
client/             React app (Vite)
  src/components/   Canvas, Toolbar, HistoryControls, ShapeView, SelectionOverlay, TextEditor, Toast
  src/hooks/        useBoard, useDrawing, useSelectTool, useShortcuts
  src/lib/          geometry, hit testing, resize maths, storage, tools
  src/store/        board reducer, undo history
server/             Node + Socket.IO server (coming in Phase 2)
shared/             Types and validation shared by client and server
```

## Roadmap

- [x] Shapes drawn from data, pressure-sensitive ink
- [x] Shapes, text, toolbar and keyboard shortcuts
- [x] Select, move, delete and resize
- [x] Undo, redo and local saving
- [ ] Real-time sync with Socket.IO
- [ ] Live cursors and presence
- [ ] MongoDB persistence and share links
- [ ] PNG export, reconnect handling, deploy

**Stretch goals:** Yjs (CRDT) instead of last-write-wins, board permissions, infinite canvas with pan and zoom, Playwright tests for two-browser sync.
