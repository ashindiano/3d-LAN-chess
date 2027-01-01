<p align="center">
  <img src="docs/banner.webp" width="100%" alt="3D LAN Chess: Challenge a friend. Outsmart the machine.">
</p>

<p align="center">
  <b><a href="https://ashindiano.github.io/3d-LAN-chess/">🔍 Live demo: analyse a game</a></b>
  &nbsp;·&nbsp;
  <b><a href="#-run-your-own-server">♟️ Run your own server</a></b>
  &nbsp;·&nbsp;
  <b><a href="#-whats-inside">✨ See what's inside</a></b>
</p>

Start it on any computer at home, and everyone on your network can play in their browser. **No accounts. No app to install.**

<table>
  <tr>
    <td align="center">
      <h2>✨ Try it now, in your browser</h2>
      <a href="https://ashindiano.github.io/3d-LAN-chess/"><img src="docs/demo-3d.webp" width="100%" alt="The end of Morphy's Opera Game playing on the 3D board, from the knight sacrifice to checkmate, while the board slowly turns"></a>
      <br><br>
      <a href="https://ashindiano.github.io/3d-LAN-chess/"><img src="docs/demo-button.svg" width="330" alt="Open the live demo"></a>
      <br><br>
      <b>Nothing to install, no account.</b> This is the analyse page, running live.<br>
      Pick a famous game under <b>Demo</b> and watch it play itself, or paste your own to see where it went wrong.<br>
      <sub>It opens in 3D. Drag to turn the board, and put your sound on.</sub>
    </td>
  </tr>
</table>

## 🌌 A board made of light

The whole window is the scene, and the board floats in it. Every piece is drawn from thousands of points of light, live in your browser.

<p align="center">
  <img src="docs/screenshots/hero-3d.jpg" width="100%" alt="A live game on the 3D board: glowing blue and orange pieces made of points of light, seen from an angle">
</p>

- **Turn it.** Drag the scene to look from any side, and scroll to zoom. On a phone, use two fingers: pinch to zoom in on a spot, slide to move the board, twist to turn it. **Reset view** puts it back.
- **Hear it.** Light and sound move together, and every square has its own two notes. [See how it works](#-light-with-sound).
- **Or keep it flat.** The switch at the top changes everything between 3D and 2D, and your browser remembers your choice.

<table>
  <tr>
    <td width="50%" align="center"><img src="docs/screenshots/live-3d.jpg" alt="The game in 3D, with a knight picked up and its moves glowing green"><br><b>3D</b></td>
    <td width="50%" align="center"><img src="docs/screenshots/live-game.png" alt="The same position on the classic green 2D board"><br><b>2D</b></td>
  </tr>
</table>

<sub>3D needs a browser with WebGL 2, which current browsers have. Without it, the game opens in 2D. One board shared on a phone or tablet is always flat, so both players can read it.</sub>

### 💡 Light with sound

On the 3D board, every move is both seen and heard. The board alone is 43,264 points of light, 676 to a square, and each square has its own pair of notes.

| When you… | The light | The sound |
|---|---|---|
| **Pick up a piece** | The points in each square it can move to rise into that square's own figure | |
| **Move** | A ripple spreads across the board, and the piece shivers like a struck string | The square's two notes, one in each ear |
| **Capture** | The taken piece bursts into sparks, with a stronger ripple | A burst of noise over the notes |
| **Give check** | The king's square pulses red, and the king trembles | A pulsing high note over the notes |

**The figures are the notes.** A square's file (a to h) sets the note in your left ear and its rank (1 to 8) the one in your right, in steps of 120 Hz: **e4** is 600 Hz and 480 Hz. Let one note push a point of light sideways and the other push it up and down, and it draws a [Lissajous figure](https://en.wikipedia.org/wiki/Lissajous_curve). That is the shape you see on the square. On a wide screen, a small scope beside the board draws it again from the sound as it plays.

**All of it is made live in your browser.** WebGL 2 shaders move the light and Web Audio plays the sound, with no graphics library, 3D models or sound files. Headphones make the two notes clearest, and you can turn sound off in **Settings**.

## ✨ What's inside

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/lobby.jpg" alt="The main screen"><br>
      <b>⚔️ Play anyone in the room</b><br>
      Send a link or show a QR code. Premoves, chat, draw offers, rematches and spectators are all there, from 1 to 15 minutes or with no timer.
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/same-screen.jpg" alt="Two boards side by side on a computer"><br>
      <b>🛋️ Share one screen</b><br>
      On a computer, each player gets their own board. On a phone or tablet, put it on the table between you: Black's side faces the other way.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/openings.jpg" alt="The opening trainer"><br>
      <b>📖 Learn openings that stick</b><br>
      Ten openings, taught move by move with the reason for each. Then play them from memory, and review them after 1, 3, 7 and 21 days.
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/puzzle.jpg" alt="A daily puzzle"><br>
      <b>🧩 Solve ten puzzles a day</b><br>
      A new set every day, from easy to hard.
    </td>
  </tr>
</table>

**🤖 Nobody around?** Play the computer at eight levels, from Beginner to Maximum. **🎨 Tired of green?** Pick from eight themes for the 2D board.

## 🔍 Find out where it went wrong

Every move you made is graded from Best to Blunder. For mistakes, you see what went wrong in plain language and what to play instead.

![A game review in 3D: a weak move explained, with the better one shown by an arrow](docs/screenshots/review.jpg)

1. Open the [analyse page][demo], or choose **Analyse a game** on your own server.
2. Paste a PGN from any site, or a chess.com game link with your chess.com username.
3. Step through the review.

**No game to hand?** Turn on **Demo** on the main screen and pick one of six famous ones, from Morphy's Opera Game to Deep Blue against Kasparov. It plays itself, with a note at each big moment.

> [!NOTE]
> Stockfish runs on your own device, so your games aren't uploaded for analysis. A chess.com link is looked up through chess.com's public API; a pasted PGN isn't sent anywhere.

<p align="center">
  <img src="docs/screenshots/review-phone.jpg" width="260" alt="A game review on a phone">
  &nbsp;&nbsp;&nbsp;&nbsp;
  <img src="docs/screenshots/same-screen-phone.png" width="260" alt="One shared board on a phone, with Black's side upside down">
  <br>
  <sub>On a phone: a game review, and one board shared across the table</sub>
</p>

<details>
<summary><b>chess.com link not working?</b></summary>

Very new games can take a few hours to appear, only the last 24 months with games are searched, and chess.com blocks some browsers. Pasting the PGN avoids all of that. Only standard chess from the normal starting position is supported.

</details>

<details>
<summary><b>Open a game straight from your phone's share menu</b></summary>

Add `?analyse=` and a URL-encoded game link or PGN to the page's address to open it ready to go. This works well from a share menu, for example with an Apple Shortcut.

</details>

## 🚀 Run your own server

You need [Node.js](https://nodejs.org) 22 or newer.

```sh
git clone https://github.com/ashindiano/3d-LAN-chess.git
cd 3d-LAN-chess
npm ci --omit=dev
npm start
```

Open <http://localhost:8765>. The terminal also shows an address and a QR code for other devices on your network.

**Then invite someone:** enter your name, pick a time control and a side, and create the game. Send the link or let them scan the QR code. Anyone else who opens the link can watch.

> [!WARNING]
> 3D LAN Chess is built for a home or office network, not the open internet. See [why](#putting-it-on-the-internet) before you expose it.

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

### Putting it on the internet

There are no accounts, and each player's seat is tied to their IP address. Over the internet, people who share a connection also share an IP address, so they can't play each other and could end up in each other's seat.

If you use a reverse proxy, run it on the same machine and have it send `X-Real-IP` or `X-Forwarded-For`.

## 🙏 Credits

- [Stockfish.js](https://github.com/nmrugg/stockfish.js), based on [Stockfish](https://github.com/official-stockfish/Stockfish): the chess engine, under [GPLv3](public/engine/COPYING.txt)
- [chess.js](https://github.com/jhlywa/chess.js): move rules
- [Lichess puzzle database](https://database.lichess.org/#puzzles): daily puzzles, CC0
- [qrcode-terminal](https://github.com/gtanner/qrcode-terminal): QR codes

This project isn't affiliated with chess.com or Lichess.

## 📄 Licence

[GPLv3](LICENSE). You're free to use, change and share this project; if you share a changed version, share its source under the same licence. Third-party parts listed under Credits keep their own licences.

[demo]: https://ashindiano.github.io/3d-LAN-chess/
