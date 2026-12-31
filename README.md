# Inkroom

**A real-time collaborative whiteboard. Draw together, see each other's cursors live.**

### [▶ Try it live: inkroom-qg37.onrender.com](https://inkroom-qg37.onrender.com)

Open a board, tap **Share**, and scan the QR code with your phone to draw on the same board from two devices. Hosted on free tiers: if nobody has used it for a while, the server takes about 30 seconds to wake up, and the board tells you when that's happening.

> 🚧 **In active development.** Drawing, real-time multiplayer, presence, saving, sharing and deployment are done. PNG export and offline editing are next.

<!-- TODO: GIF of two windows drawing together with live cursors -->

## Features

**Working now**

- ✍️ **Ink that feels like ink.** Strokes thicken under pressure or when you draw slowly, and thin out on quick flicks. Real stylus pressure is used when available; otherwise it's simulated from speed.
- 🔷 **Shapes and text.** Rectangles, ellipses, lines and multi-line text. Hold **Shift** for squares, circles and 15° line snapping, **Alt** to draw from the centre.
- 🖱️ **Select, move and resize.** Selection box, Shift+click, Ctrl+A. Eight resize handles, proportional resizing, flipping past an edge (even pen strokes mirror), endpoint grips for lines.
- ↩️ **Undo and redo for everything.** Group moves, resizes and held-down nudges are each one step. Deleted shapes come back at their original depth. Clearing the board needs no "Are you sure?", just an Undo button.
- 🌐 **Real-time multiplayer.** Everyone on the same board URL sees every change instantly, including undo and redo. Someone joining late gets the whole board.
- ⚖️ **Clashes settle the same way everywhere.** When two people edit the same shape, every screen lands on the same result, even if their device clocks disagree.
- 👀 **See each other work.** Everyone's cursor glides across the board with their name on it, even over the toolbar. Strokes and shapes appear on other screens while they're still being drawn, moves and resizes play out live, text appears letter by letter as it's typed, and what someone has selected is outlined in their colour.
- 🧑‍🤝‍🧑 **Who's here, at a glance.** An avatar row shows everyone on the board. Each person gets a friendly random name (click your avatar to rename yourself) and a colour nobody else on the board has.
- 🖱️ **Inkroom's own cursors.** A custom arrow for selecting, a crosshair for shapes, and a pen cursor that previews the colour and size of the stroke you're about to draw. Everyone else's cursors use the same arrow, in their colour.
- 🛡️ **A server that trusts nothing.** Every incoming event is validated and size-limited, and the server stamps who made each change, so nobody can pose as someone else.
- 💾 **Boards are saved for good.** Every board is saved to MongoDB in the background and survives server restarts and redeploys. A "Saving… / Saved" indicator only says "Saved" once the database has confirmed every one of your changes.
- 🔗 **Share in one tap.** A Share menu copies the link, opens your phone's share sheet, or shows a QR code so someone across the table can scan their way onto the board.
- 🏷️ **Board titles, live.** Click "Untitled board" to name it. Every open tab, and the browser tab title, updates instantly.
- 🗂️ **Your boards.** The home page lists boards you've opened in this browser, with a miniature of each and when it was last edited. No account needed.
- ⌨️ **Keyboard first.** Every tool and colour has a shortcut, arrow keys nudge, and shortcuts stay quiet while you type.
- 📱 **Mouse, trackpad, touch and stylus.** One pointer-event code path for all of them, with bigger grab areas for fingers, a thumb-friendly toolbar and a tap-to-delete button on phones.
- ♿ **Accessible toolbar.** Labelled buttons, pressed states, visible focus rings.

**Coming next**

- Export to PNG
- Keeping changes made while offline, and sending them on reconnect
- A live deployment

## Tech stack

| Layer | Tools |
|---|---|
| Frontend | React 19, TypeScript, Tailwind CSS v4, Vite, React Router |
| Drawing | SVG, [perfect-freehand](https://github.com/steveruizok/perfect-freehand) |
| Realtime | Node (running TypeScript natively), Express, Socket.IO |
| Database | MongoDB (Atlas in production) with the official driver; a throwaway MongoDB in tests |
| Testing | Vitest: unit tests, plus integration tests with a real server and real socket clients |
| Hosting | Render (the app as a static site, and the socket server), MongoDB Atlas (database) |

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
             │   MongoDB (saved in the   │
             │   background)            │
```

1. The browser applies a change locally first, so drawing feels instant.
2. The change goes to the socket server as an event.
3. The server validates it, applies it to its copy of the board with the same reducer the browser uses, and sends it to everyone else in the same room.
4. A late joiner, or a tab that reconnects, gets the server's whole board in one `board:state`.
5. The server saves the board to MongoDB in the background, so it survives a restart.

### Socket events

| Event | Direction | Payload | When |
|---|---|---|---|
| `board:join` | client → server | boardId, userId, name, previous colour | Board page loads, and after a reconnect |
| `board:state` | server → client | shapes, title, serverTime | Reply to join, or to put a client back in sync after a refused change |
| `shape:add` | both ways | shape | A shape is committed |
| `shape:update` | both ways | id, changes, updatedAt, updatedBy | Move, resize, edit text |
| `shape:delete` | both ways | id | Delete, or undo of an add |
| `board:clear` | both ways | none | Clear board |
| `board:saved` | server → client | through: how many of your changes are stored | After each save |
| `board:title` | server → client | title | Someone renames the board |
| `presence:update` | server → client | everyone on the board: id, name, colour | Someone joins, leaves or renames |
| `user:update` | client → server | name | You rename yourself |
| `cursor:move` | both ways | point (or null when the pointer leaves), plus userId from the server | Pointer moves, at most every 50 ms |
| `selection:change` | both ways | ids, plus userId from the server | Your selection changes |
| `draft:update` | both ways | shapes as they look mid-action: being drawn, moved, resized or typed (empty when done), plus userId from the server | During any action, at most every 50 ms |

The reducer actions use these exact names, and the event types live in `shared/events.ts`. A change from another user goes through the same code path as your own, and every payload is type-checked on both sides.

### REST API

Drawing goes over the socket; things that happen once go over plain HTTP.

| Method | Path | Body | Returns |
|---|---|---|---|
| `POST` | `/api/boards` | optional `title` | `201` and the new board's summary, including its id |
| `GET` | `/api/boards/:id` | none | the summary: id, title, shapeCount, createdAt, updatedAt (`404` if it doesn't exist) |
| `PATCH` | `/api/boards/:id` | `title` | the updated summary; everyone on the board gets `board:title` |
| `GET` | `/health` | none | `{ "ok": true }`, for the host's health checks |

Bodies are capped at 2 KB, titles are tidied and limited to 60 characters, and each IP gets 60 API requests a minute (`429` with `Retry-After` past that).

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
- **Live activity is volatile, but where you stop always arrives.** Cursor and preview messages in the middle of a movement are Socket.IO *volatile* events: if a connection is busy, an old position is dropped instead of queued. Each client sends at most 20 a second, and the server passes on at most one per 15 ms per person. A message that arrives too soon is held, not dropped, with only the newest kept, and once movement pauses the latest position is resent reliably. This came from testing the live deployment: over a real network, messages sent 50 ms apart can arrive 2 ms apart, and simply dropping "too soon" messages (fine on localhost) left cursors frozen short of where they stopped.
- **One live preview for every kind of action.** Drawing, moving, resizing and typing all send the same thing: the shapes as they look right now. Receivers draw a preview of an existing shape in its place (so you watch it move) and a brand-new one faded on top. When the action ends, the real change is sent first and the preview cleared a moment after, so nothing ever jumps back for a frame.
- **The presence list is the single source of truth for who's here.** Cursors, selections and drafts belong to whoever sent them; when someone drops out of the presence list, everything of theirs disappears with them. No separate "remove my cursor" message can get lost.
- **Cursors are eased, not just drawn.** Positions arrive 20 times a second; every frame, each remote cursor moves part of the way towards its latest position (time-based, so it looks the same at 60 or 120 Hz). The animation writes straight to the DOM instead of re-rendering React, and stops once every cursor has arrived.
- **The server hands out colours.** You keep your colour after a refresh if it's still free; otherwise you get the least-used one, so nobody on a board shares a colour while free ones remain.
- **Working copy in memory, saved in the background.** The server applies changes to its in-memory copy instantly and writes to MongoDB about 2 seconds after a board goes quiet, at least every 10 seconds while people keep drawing, immediately when the last person leaves, and for every board on shutdown. One write per burst of activity instead of one per stroke, and drawing never waits on the database. The server is the only writer, so each save simply replaces the stored board: nothing to merge.
- **One document per board.** A board is always loaded and saved whole, so one document is one read to open and one write to save. The trade-off is MongoDB's 16 MB document limit, so boards are capped at about 8 MB. Shapes are re-validated when loaded, so a bad document can't break a board.
- **"Saved" is exact, not hopeful.** Each tab counts the changes it sends; the server counts them as they arrive and, when the database confirms a save, tells each tab how many of its changes are stored. Both sides count the same messages in the same order, so "Saved" never appears early.
- **One storage interface, two backends.** `MongoStore` in production, `MemoryStore` for development and tests, so cloning the repo and running `npm run dev` works without a database. MongoDB-specific code is tested against a real, throwaway MongoDB (mongodb-memory-server).
- **Socket for drawing, REST for one-off actions.** Creating a board, reading its summary and renaming it are request-and-response by nature, so they're plain HTTP with clear status codes. A rename then goes out to everyone on the board over the socket, so open tabs update without polling.
- **The server makes board ids.** `POST /api/boards` generates the id from 9 random bytes (12 URL-safe characters, about 4.7 × 10²¹ possibilities), since a board link is its only key. If the server can't be reached, the app makes an equally long random id itself and the board is created on first join.
- **"Your boards" lives in the browser, not an account.** The list and the miniatures come from localStorage, and the server only fills in the latest title and edit time. Nothing to sign up for, nothing to leak; the trade-off is that the list doesn't follow you to another device.
- **The QR code is drawn as one SVG path.** A tiny encoder (uqr) produces the modules, and each row of dark modules becomes one rectangle in a single path: sharp at any size, with no image or canvas.
- **Only the app's own site can connect, even over WebSockets.** Browsers enforce CORS on HTTP requests but not on WebSocket connections, so Socket.IO's `cors` setting alone would let any website open a socket to the server. The server also checks the `Origin` header on every connection, whatever the transport, with tests for both.
- **Honest about free hosting.** Render's free tier puts the server to sleep after 15 minutes without visitors, and waking takes about 30 seconds. The home page pokes the server as soon as it loads, so it's usually awake by the time you open a board; if it isn't, the board says "Waking up the server…" instead of a vague spinner, and New board doesn't wait for it.
- **Honest limit: one server instance.** Boards live in one process's memory while open. Running several instances would need a shared adapter (e.g. Redis) and sticky sessions; for a portfolio-scale app, one instance keeps the design simple and correct.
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

No configuration is needed in development: without a database, boards are kept in memory and the server's startup log says so. For production you also need `CLIENT_ORIGIN`, and the client needs `VITE_SOCKET_URL`.

### Saving boards with MongoDB Atlas (free)

1. Create a free account at [mongodb.com/atlas](https://www.mongodb.com/atlas) and create a cluster on the free **M0** tier.
2. Under **Database Access**, add a database user with a password, with read and write access.
3. Under **Network Access**, allow your current IP for local development. For a host like Render, whose outgoing IPs change, allow `0.0.0.0/0`; the database user's password is then what protects it.
4. Click **Connect → Drivers** and copy the connection string.
5. Copy `server/.env.example` to `server/.env` and set `MONGODB_URI` to that string, with your password filled in. `MONGODB_DB` defaults to `inkroom`.
6. Restart `npm run dev`. The startup log now says "Boards are saved to MongoDB".

`server/.env` is in `.gitignore`, so the connection string never reaches GitHub.

## Deploy

Both the app (a static site on Render's CDN) and the server run on **Render**, and boards are stored in **MongoDB Atlas**. Both have free tiers, and one blueprint, `render.yaml`, describes the whole deployment.

```
 Phone / laptop ──► Render static site (the app)
        │
        └── socket + REST ──► Render web service (Node server) ──► MongoDB Atlas
```

1. **Atlas:** set up a cluster as described above. Under Network Access, allow `0.0.0.0/0`, because Render's addresses change.
2. **Render:** New → Blueprint → pick this repo. `render.yaml` creates both services: **inkroom** (the app) and **inkroom-server** (Node 24, health check). When asked:
   - `MONGODB_URI`: your Atlas connection string.
   - `CLIENT_ORIGIN`: the app's address, e.g. `https://inkroom.onrender.com`.
   - `VITE_SOCKET_URL`: the server's address, e.g. `https://inkroom-server.onrender.com`.

   Render shows each service's address once it's created; if a name was taken, it has a suffix, so update the two addresses above and redeploy.

Pushing to `main` redeploys both. Link previews pick up the app's address automatically.

Prefer other hosts for the app? `netlify.toml` and `vercel.json` build it on Netlify or Vercel too: set `VITE_SOCKET_URL` there, and point `CLIENT_ORIGIN` at that address.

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
  src/pages/        Home (with "Your boards"), Board, NotFound
  src/components/   Canvas, Toolbar, HistoryControls, ShapeView, SelectionOverlay, SelectionActions, TextEditor,
                    AvatarRow, RemoteCursors, RemoteActivity (others' selections), ConnectionStatus, SaveStatus,
                    BoardTitle, ShareMenu
  src/hooks/        useBoard, useBoardSync, useBoardTitle, usePresence, useLiveByUser, useShareSelection, useShareCursor,
                    useDrawing, useSelectTool, useShortcuts
  src/lib/          geometry, hit testing, resize maths, clock sync, custom cursors, easing, throttling, live sending,
                    identity, socket, REST client, recent boards, miniatures, QR codes, relative times, storage, tools
  src/store/        undo history and outbox
server/             Node + Express + Socket.IO
  src/boards.ts     open boards: working copy in memory, background saving, size limit, create and rename
  src/routes/       REST API (create, summary, rename) with a per-IP rate limit
  src/storage/      BoardStore interface, MongoStore, MemoryStore
  src/sockets/      board events (join, validate, apply, relay, saved) and presence (who's here, cursors, selections, drafts)
  test/             integration tests with real socket clients, the REST API, persistence, a real throwaway MongoDB
render.yaml         Render blueprint: the app (static site) and the server; netlify.toml / vercel.json for other hosts
shared/             Shared by client and server: types, board reducer, socket events, validation, limits, presence
```

## Roadmap

- [x] Shapes drawn from data, pressure-sensitive ink
- [x] Shapes, text, toolbar and keyboard shortcuts
- [x] Select, move, delete and resize
- [x] Undo, redo and local saving
- [x] Real-time sync with Socket.IO
- [x] Live cursors and presence
- [x] MongoDB persistence and share links
- [x] Deployed: Render (app and server) and MongoDB Atlas
- [ ] PNG export, keeping offline changes

**Stretch goals:** Yjs (CRDT) instead of last-write-wins, board permissions, infinite canvas with pan and zoom, Playwright tests for two-browser sync.
