# Inkroom

**A real-time collaborative whiteboard. Draw together, see each other's cursors live.**

> 🚧 **In active development.** Drawing and real-time multiplayer work; live cursors are next.
> Live demo and demo GIF coming once it's deployed.

<!-- TODO: live link here -->
<!-- TODO: GIF of two windows drawing together with live cursors -->

## Features

**Working now**

- ✍️ **Ink that feels like ink.** Strokes thicken under pressure or when you draw slowly, and thin out on quick flicks. Real stylus pressure is used when available; otherwise it's simulated from speed.
- 🔷 **Shapes and text.** Rectangles, ellipses, lines and multi-line text. Hold **Shift** for squares, circles and 15° line snapping, **Alt** to draw from the centre.
- 🖱️ **Select, move and resize.** Selection box, Shift+click, Ctrl+A. Eight resize handles, proportional resizing, flipping past an edge (even pen strokes mirror), endpoint grips for lines.
- ↩️ **Undo and redo for everything.** Group moves, resizes and held-down nudges are each one step. Deleted shapes come back at their original depth. Clearing the board needs no "Are you sure?", just an Undo button.
- 🌐 **Real-time multiplayer.** Everyone on the same board URL sees every change instantly, including undo and redo. Someone joining late gets the whole board.
- ⚖️ **Clashes settle the same way everywhere.** When two people edit the same shape, every screen lands on the same result, even if their device clocks disagree.
- 🛡️ **A server that trusts nothing.** Every incoming event is validated and size-limited, and the server stamps who made each change, so nobody can pose as someone else.
- 💾 **Nothing lost on refresh.** The board is saved locally after each burst of changes, and saved data is validated shape by shape, so a corrupted save can't crash the app.
- ⌨️ **Keyboard first.** Every tool and colour has a shortcut, arrow keys nudge, and shortcuts stay quiet while you type.
- 📱 **Mouse, trackpad, touch and stylus.** One pointer-event code path for all of them, with bigger grab areas for fingers, a thumb-friendly toolbar and a tap-to-delete button on phones.
- ♿ **Accessible toolbar.** Labelled buttons, pressed states, visible focus rings.

**Coming next**

- Live cursors and an avatar row showing who's here
- Boards saved to MongoDB and shareable by link
- Export to PNG

## Tech stack

| Layer | Tools |
|---|---|
| Frontend | React 19, TypeScript, Tailwind CSS v4, Vite, React Router |
| Drawing | SVG, [perfect-freehand](https://github.com/steveruizok/perfect-freehand) |
| Realtime | Node (running TypeScript natively), Express, Socket.IO |
| Database *(planned)* | MongoDB Atlas, Mongoose |
| Testing | Vitest: unit tests, plus integration tests with a real server and real socket clients |
| Hosting *(planned)* | Netlify or Vercel (frontend), Render (socket server) |

## How it works

The rule for the whole build: **shapes are data, and the screen is just a picture of that data.**

A board is a list of shapes. Every change, whether you draw, move, resize or delete, is an action that goes through a single reducer. Components only render what's in that list. Undo, sync, saving and export all build on that one idea.

### Architecture

```
 Browser A ──┐                          ┌── Browser B
 (React)     │   Socket.IO events       │   (React)
             ├──► Node + Socket.IO ◄────┤
             │    one room per board    │
             │           │              │
             │           ▼              │
             │   MongoDB (Phase 4)      │
```

1. The browser applies a change locally first, so drawing feels instant.
2. The change goes to the socket server as an event.
3. The server validates it, applies it to its copy of the board with the same reducer the browser uses, and sends it to everyone else in the same room.
4. A late joiner, or a tab that reconnects, gets the server's whole board in one `board:state`.
5. *(Phase 4)* The server saves the board to MongoDB so it survives a restart.

### Socket events

| Event | Direction | Payload | When |
|---|---|---|---|
| `board:join` | client → server | boardId, userId | Board page loads, and after a reconnect |
| `board:state` | server → client | shapes, serverTime | Reply to join, or to put a client back in sync after a refused change |
| `shape:add` | both ways | shape | A shape is committed |
| `shape:update` | both ways | id, changes, updatedAt, updatedBy | Move, resize, edit text |
| `shape:delete` | both ways | id | Delete, or undo of an add |
| `board:clear` | both ways | none | Clear board |
| `cursor:move` *(Phase 3)* | both ways | userId, x, y | Pointer moves, throttled to ~50 ms |
| `presence:update` *(Phase 3)* | server → client | users in the room | Someone joins or leaves |

The reducer actions use these exact names, and the event types live in `shared/events.ts`. A change from another user goes through the same code path as your own, and every payload is type-checked on both sides.

## Decisions and trade-offs

- **SVG over canvas.** Each shape is its own element, so styling and rendering stay declarative in React. It's comfortably fast for the hundreds of shapes a whiteboard holds.
- **perfect-freehand for ink, instead of writing my own.** Stroke outline maths is a solved problem. Using a small, focused library left my time for the parts that make this project interesting: the sync layer and the interaction design.
- **Hit testing with geometry, not the DOM.** Clicks are tested against each shape's maths. That gives thin lines a forgiving grab area, lets a stroke win over the empty inside of a hollow shape, and powers the selection box. It's all pure functions with unit tests.
- **Undo by inverse operations, not board snapshots.** Each change is recorded with its opposite (add ↔ delete, "move here" ↔ "move back"), and undo applies the opposite as an ordinary action. Restoring a snapshot would also wipe out other people's work. Inverses only touch your own changes, and they sync like any other event.
- **One reducer on both sides.** `shared/board.ts` runs in the browser and on the server, so the server's copy of a board can't drift from what users see.
- **An outbox instead of sending from components.** Local changes, including undo and redo, are queued with a sequence number and sent once. Changes from other people never enter the queue, so nothing can echo back and forth.
- **Last-write-wins, in server time, with a tie-breaker.** When a browser joins, it measures how far its clock is from the server's and stamps every change in server time, so a device with a fast clock can't win every clash. When two edits carry exactly the same timestamp, the higher user id wins, so every screen settles on the same result. It's simple and predictable for a few users per board; Yjs (a CRDT) is a stretch goal.
- **The server decides who made a change.** `updatedBy` is overwritten with the id the connection joined with, and timestamps far in the future are refused, so a modified client can't impersonate someone or win every clash.
- **Validation and limits live in `shared/`.** The same `isShape` check guards saved boards in the browser and every incoming socket event on the server, with shared limits (`shared/limits.ts`) on pen points, text length and shapes per board. A refused change gets the sender a fresh `board:state`, so their screen never shows something the server rejected.
- **Preview while dragging, commit on release.** Moves and resizes only change what's on screen until you let go. Then each shape gets one `shape:update`, carrying only the fields that changed. That keeps undo history clean and network traffic small.
- **Node runs the server's TypeScript directly.** Node's built-in type stripping means no build step and no compiled output to deploy; `tsc` only type-checks.
- **Stroke width stays constant when resizing.** Resizing changes size, and the width buttons change weight, the same as Figma's and Excalidraw's defaults.

## Run it locally

You need Node 22.18 or newer.

```bash
git clone https://github.com/WebghostX01/real-time-collaborative-whiteboard.git
cd real-time-collaborative-whiteboard
npm install
npm run dev
```

This starts the socket server on port 3001 and the app with Vite. Open the URL Vite prints, click **New board**, then open the same board URL in a second tab and draw in both.

To try it on your phone, run `npm run dev -w server` in one terminal and `npm run dev -w client -- --host` in another, then open the "Network" URL on the same Wi-Fi.

No configuration is needed in development. For production, see `server/.env.example` (`PORT`, `CLIENT_ORIGIN`); the client needs `VITE_SOCKET_URL`.

### Scripts (from the repo root)

| Command | What it does |
|---|---|
| `npm run dev` | Start the server and the app together |
| `npm test` | Run the client and server test suites |
| `npm run typecheck` | Type-check the server and build the client |
| `npm run lint` | Lint with oxlint |

## Project structure

```
client/             React app (Vite)
  src/pages/        Home, Board, NotFound
  src/components/   Canvas, Toolbar, HistoryControls, ShapeView, SelectionOverlay, SelectionActions, TextEditor, ConnectionStatus
  src/hooks/        useBoard, useBoardSync, useDrawing, useSelectTool, useShortcuts
  src/lib/          geometry, hit testing, resize maths, clock sync, socket, storage, tools
  src/store/        undo history and outbox
server/             Node + Express + Socket.IO
  src/sockets/      board events: join, validate, apply, relay
  test/             integration tests with real socket clients
shared/             Shared by client and server: types, board reducer, socket events, validation, limits
```

## Roadmap

- [x] Shapes drawn from data, pressure-sensitive ink
- [x] Shapes, text, toolbar and keyboard shortcuts
- [x] Select, move, delete and resize
- [x] Undo, redo and local saving
- [x] Real-time sync with Socket.IO
- [ ] Live cursors and presence
- [ ] MongoDB persistence and share links
- [ ] PNG export, reconnect handling, deploy

**Stretch goals:** Yjs (CRDT) instead of last-write-wins, board permissions, infinite canvas with pan and zoom, Playwright tests for two-browser sync.
