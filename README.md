<p align="center">
  <img src="docs/banner.webp" width="100%" alt="3D LAN Chess: Challenge a friend. Outsmart the machine.">
</p>

<p align="center">
  Chess on a board made of light. Start it on one computer, and everyone on your network plays in their browser.<br>
  <b>No accounts. No app to install.</b>
</p>

<table>
  <tr>
    <td align="center">
      <a href="https://ashindiano.github.io/3d-LAN-chess/"><img src="docs/demo-3d.webp" width="100%" alt="The end of Morphy's Opera Game playing on the 3D board, from the knight sacrifice to checkmate, while the board slowly turns"></a>
      <br><br>
      <a href="https://ashindiano.github.io/3d-LAN-chess/"><img src="docs/demo-button.svg" width="330" alt="Open the live demo"></a>
      <br><br>
      Play the computer, watch a famous game play itself, or paste your own to see where it went wrong.<br>
      <sub>🔊 Sound on. Drag to turn the board.</sub>
    </td>
  </tr>
</table>

## 🎧 Every square has its own sound

<img src="docs/notes.svg" width="100%" alt="Six glowing looped shapes, one each for the squares a2, b3, e4, d5, f6 and g8, with the two notes that draw them">

Each square plays two notes, one in each ear, and **those notes draw its shape**. Pick up a piece, and the squares it can reach light up with theirs. Moves ripple across the board, captures burst into sparks, and a king in check trembles.

It's all made live with WebGL 2 and Web Audio: no graphics library, no 3D models, no sound files.

## ✨ What's inside

<table>
  <tr>
    <td width="50%" valign="top"><img src="docs/screenshots/lobby.jpg" alt="The main screen"><br><b>⚔️ Play anyone in the room</b><br>Send a link or show a QR code.</td>
    <td width="50%" valign="top"><img src="docs/screenshots/review.jpg" alt="A game review: a weak move explained, with the better one shown by an arrow"><br><b>🔍 See where it went wrong</b><br>Stockfish grades your moves, in plain language.</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><img src="docs/screenshots/same-screen.jpg" alt="Two boards side by side on a computer"><br><b>🛋️ Share one screen</b><br>Two boards on a computer, or one phone on the table.</td>
    <td width="50%" valign="top"><img src="docs/screenshots/live-game.png" alt="A game on the classic green 2D board"><br><b>🎨 Or keep it flat</b><br>One switch to 2D, with eight themes.</td>
  </tr>
</table>

<p align="center">
  🤖 <b>8</b> computer levels &nbsp;·&nbsp; 📖 <b>10</b> openings to learn &nbsp;·&nbsp; 🧩 <b>10</b> new puzzles a day
</p>

## 🚀 Run your own

With [Node.js](https://nodejs.org) 22 or newer:

```sh
git clone https://github.com/ashindiano/3d-LAN-chess.git
cd 3d-LAN-chess
npm ci --omit=dev
npm start
```

Open <http://localhost:8765>, create a game, and share the link or QR code.

> [!WARNING]
> Made for a home or office network, not the open internet.

<details>
<summary><b>Use Docker instead (Linux or a Synology NAS)</b></summary>

```sh
docker build -t lan-chess .
docker run -d --name lan-chess --network host --restart unless-stopped -v lan-chess-data:/data lan-chess
```

Host networking matters: the server needs to see each player's real address. On Mac or Windows, use Node.js instead.

[compose.yaml](compose.yaml) is set up for a Synology NAS. To use it elsewhere, change the `/volume1/docker/chess/data` path to a folder that user ID 1000 can write to, then run `docker compose up -d --build`.

</details>

<details>
<summary><b>Settings</b></summary>

All optional, set as environment variables:

| Variable | Default | What it does |
|---|---|---|
| `PORT` | `8765` | Port the server listens on |
| `DB` | `rooms.json` | File where games are saved, so they survive a restart |
| `PUBLIC_URL` | – | Your own address, such as `https://chess.example.com`, used in invite links and QR codes |

</details>

<details>
<summary><b>Why not on the internet?</b></summary>

There are no accounts, and each player's seat is tied to their IP address. Over the internet, people who share a connection also share an IP address, so they can't play each other and could end up in each other's seat.

If you use a reverse proxy, run it on the same machine and have it send `X-Real-IP` or `X-Forwarded-For`.

</details>

<details>
<summary><b>Analysing your games: links, privacy and shortcuts</b></summary>

- **Privacy:** Stockfish runs on your own device. A chess.com link is looked up through chess.com's public API; a pasted PGN isn't sent anywhere.
- **chess.com link not working?** Very new games can take a few hours to appear, only the last 24 months with games are searched, and chess.com blocks some browsers. Pasting the PGN avoids all of that. Only standard chess from the normal starting position is supported.
- **From your phone's share menu:** add `?analyse=` and a URL-encoded game link or PGN to the page's address to open it ready to go. This works well from a share menu, for example with an Apple Shortcut.

</details>

## 🙏 Credits

Built on [Stockfish.js](https://github.com/nmrugg/stockfish.js) ([Stockfish](https://github.com/official-stockfish/Stockfish), [GPLv3](public/engine/COPYING.txt)), [chess.js](https://github.com/jhlywa/chess.js), the [Lichess puzzle database](https://database.lichess.org/#puzzles) (CC0) and [qrcode-terminal](https://github.com/gtanner/qrcode-terminal). Not affiliated with chess.com or Lichess.

**Licence:** [GPLv3](LICENSE). Share a changed version, and share its source under the same licence. Third-party parts keep their own.
