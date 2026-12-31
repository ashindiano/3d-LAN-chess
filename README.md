# LAN Chess

A free chess server you run yourself, plus a game analyser that needs no server at all.

- **Play:** start it on any computer at home, and everyone on your network can play in their browser. No accounts, no app to install.
- **Analyse:** review your games with Stockfish, right in your browser. **[Open the analyser][demo]**

![A live game between two players](docs/screenshots/live-game.png)

## Which one do I want?

| | [Analyse page][demo] | Your own server |
|---|---|---|
| Set-up | None, just open it | Node.js or Docker |
| Analyse your games | ✅ | ✅ |
| Play friends on your network | – | ✅ |
| Play the computer | – | ✅ |
| Two players on one screen | – | ✅ |
| Opening trainer and daily puzzles | – | ✅ |

## Analyse a game

1. Open the [analyse page][demo], or choose **Analyse a game** on your own server.
2. Paste a PGN from any site, or a chess.com game link with your chess.com username.
3. Step through the review.

Every move you made is graded from Best to Blunder. For mistakes, you see what went wrong in plain language and what to play instead.

![A game review with a mistake explained](docs/screenshots/review.png)

Stockfish runs on your own device, so your games aren't uploaded for analysis. A chess.com link is looked up through chess.com's public API; a pasted PGN isn't sent anywhere.

**Link not working?** Very new games can take a few hours to appear, only the last 24 months with games are searched, and chess.com blocks some browsers. Pasting the PGN avoids all of that. Only standard chess from the normal starting position is supported.

**Shortcut:** add `?analyse=` and a URL-encoded game link or PGN to the page's address to open it ready to go. This works well from a phone's share menu, for example with an Apple Shortcut.

## Run your own chess server

### With Node.js

You need [Node.js](https://nodejs.org) 22 or newer.

```sh
git clone https://github.com/USERNAME/chess.git
cd chess
npm ci --omit=dev
npm start
```

Open <http://localhost:8765>. The terminal also shows an address and a QR code for other devices on your network.

### With Docker (Linux)

```sh
docker build -t lan-chess .
docker run -d --name lan-chess --network host --restart unless-stopped -v lan-chess-data:/data lan-chess
```

Host networking matters: the server needs to see each player's real address. On Mac or Windows, use Node.js instead.

[compose.yaml](compose.yaml) is set up for a Synology NAS. To use it elsewhere, change the `/volume1/docker/chess/data` path to a folder that user ID 1000 can write to, then run `docker compose up -d --build`.

### Invite a friend

1. Enter your name, pick a time control and a side, and create the game.
2. Send the invite link, or let your friend scan the QR code.
3. Anyone else who opens the link can watch.

![The main screen](docs/screenshots/lobby.png)

### Settings

All optional, set as environment variables:

| Variable | Default | What it does |
|---|---|---|
| `PORT` | `8765` | Port the server listens on |
| `DB` | `rooms.json` | File where games are saved, so they survive a restart |
| `PUBLIC_URL` | – | Your own address, such as `https://chess.example.com`, used in invite links and QR codes |

### Before you put it on the internet

It's built for a home or office network. There are no accounts, and each player's seat is tied to their IP address. Over the internet, people who share a connection also share an IP address, so they can't play each other and could end up in each other's seat.

If you use a reverse proxy, run it on the same machine and have it send `X-Real-IP` or `X-Forwarded-For`.

## More to do on your server

### Learn openings

Ten openings, taught move by move with the reason for each. Then play them from memory, and the trainer brings them back for review after 1, 3, 7 and 21 days.

![The opening trainer](docs/screenshots/openings.png)

### Solve daily puzzles

Ten new puzzles a day, from easy to hard.

![A daily puzzle](docs/screenshots/puzzle.png)

### Share one screen

On a computer, each player gets their own board. On a phone or tablet, put it on the table between you: Black's side faces the other way.

![Two boards side by side on a computer](docs/screenshots/same-screen.png)

<p align="center">
  <img src="docs/screenshots/same-screen-phone.png" width="300" alt="One shared board on a phone, with Black's side upside down">
  &nbsp;&nbsp;
  <img src="docs/screenshots/review-phone.png" width="300" alt="A game review on a phone">
</p>

### And also

- Eight computer levels, from Beginner to Maximum
- Time controls from 1 to 15 minutes, or no timer
- Premoves, chat, draw offers, rematches and spectators
- Eight board themes

## Host your own analyse page

The analyse page is a static site, so GitHub Pages can host it for free:

1. Fork this repository.
2. In your fork, open **Settings → Pages** and set **Source** to **Deploy from a branch**.
3. Choose the `main` branch and the `/docs` folder, then save.

It will be at `https://<your-username>.github.io/<repository>/`.

The page in `docs/` is generated from `public/`. If you change the code, rebuild it and commit the result:

```sh
npm run build:pages
cp -R dist/. docs/
```

For any other static host, upload the `dist/` folder.

## Development

There's no build step for the server. Reload the page after changing anything in `public/`; restart the server after changing `server.js`.

| Path | What's in it |
|---|---|
| `server.js` | Web server, rooms, clocks and rules |
| `public/index.html` | The board, main screen and styles |
| `public/analyse.js` | Importing games from chess.com links and PGNs |
| `public/review.js` | Engine review and explanations |
| `public/cpu.js` | Computer opponent |
| `public/openings.js`, `public/puzzles.js` | Opening trainer and daily puzzles |
| `build-pages.js` | Builds the analyse-only site into `dist/` |

The tests run against a live server. Each part (`core`, `cpu`, `local`, `analyse`) needs a freshly started one:

```sh
npm ci
# Terminal 1
DB=/tmp/chess-test.json CHESSCOM_API=http://localhost:8899 npm start
# Terminal 2
PART=core node test.js
```

## Credits

- [Stockfish.js](https://github.com/nmrugg/stockfish.js), based on [Stockfish](https://github.com/official-stockfish/Stockfish): the chess engine, under [GPLv3](public/engine/COPYING.txt)
- [chess.js](https://github.com/jhlywa/chess.js): move rules
- [Lichess puzzle database](https://database.lichess.org/#puzzles): daily puzzles, CC0
- [qrcode-terminal](https://github.com/gtanner/qrcode-terminal): QR codes

This project isn't affiliated with chess.com or Lichess.

## Licence

[GPLv3](LICENSE). You're free to use, change and share this project; if you share a changed version, share its source under the same licence. Third-party parts listed under Credits keep their own licences.

[demo]: https://USERNAME.github.io/chess/
