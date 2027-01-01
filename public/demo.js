/* Demo mode, under the main screen: famous games that play themselves, with a note at the big moments, while the normal review runs.
 * Uses the page's globals and analyse.js (anParse, anEnter). Everything is in this file, so it works offline.
 * side = whose moves are reviewed; by and vs = the short names of that player and the other one. notes: [half-move, text], shown once that half-move is on the board. */
const DEMOS = [
  { name: 'The Opera Game', by: 'Morphy', year: 1858, side: 'w', vs: 'the Duke', white: 'Paul Morphy', black: 'Duke of Brunswick and Count Isouard', result: '1-0',
    intro: 'Paris, 1858. Morphy plays two noblemen in a box at the opera and wins in 17 moves.',
    moves: '1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8#',
    notes: [[19, 'Morphy gives up a knight to open lines towards a king still stuck in the centre.'], [25, 'Now a rook for the pinned knight. Every white piece is joining the attack.'], [31, 'And the queen! Black has no choice but to take it.'], [33, 'Checkmate, by a rook and a bishop, the last attackers White has left.']] },
  { name: 'The Immortal Game', by: 'Anderssen', year: 1851, side: 'w', white: 'Adolf Anderssen', vs: 'Kieseritzky', black: 'Lionel Kieseritzky', result: '1-0',
    intro: 'London, 1851. A casual game in which Anderssen gives away almost everything he has.',
    moves: '1. e4 e5 2. f4 exf4 3. Bc4 Qh4+ 4. Kf1 b5 5. Bxb5 Nf6 6. Nf3 Qh6 7. d3 Nh5 8. Nh4 Qg5 9. Nf5 c6 10. g4 Nf6 11. Rg1 cxb5 12. h4 Qg6 13. h5 Qg5 14. Qf3 Ng8 15. Bxf4 Qf6 16. Nc3 Bc5 17. Nd5 Qxb2 18. Bd6 Bxg1 19. e5 Qxa1+ 20. Ke2 Na6 21. Nxg7+ Kd8 22. Qf6+ Nxf6 23. Be7#',
    notes: [[21, 'The first gift: Anderssen leaves his bishop on b5 to be taken.'], [35, 'Both of White\'s rooks are now there for the taking.'], [37, 'A quiet pawn move that shuts Black\'s queen out of the defence.'], [43, 'The queen goes too. The knight has to take it.'], [45, 'Checkmate with two knights and a bishop, against an army that never got out of bed.']] },
  { name: 'The Evergreen Game', by: 'Anderssen', year: 1852, side: 'w', white: 'Adolf Anderssen', vs: 'Dufresne', black: 'Jean Dufresne', result: '1-0',
    intro: 'Berlin, 1852. Anderssen again, with one of the most admired finishes in chess.',
    moves: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. b4 Bxb4 5. c3 Ba5 6. d4 exd4 7. O-O d3 8. Qb3 Qf6 9. e5 Qg6 10. Re1 Nge7 11. Ba3 b5 12. Qxb5 Rb8 13. Qa4 Bb6 14. Nbd2 Bb7 15. Ne4 Qf5 16. Bxd3 Qh5 17. Nf6+ gxf6 18. exf6 Rg8 19. Rad1 Qxf3 20. Rxe7+ Nxe7 21. Qxd7+ Kxd7 22. Bf5+ Ke8 23. Bd7+ Kf8 24. Bxe7#',
    notes: [[7, 'The Evans Gambit: a pawn in return for time and open lines.'], [37, 'Anderssen lets his knight go and brings his last rook into play.'], [39, 'The finish starts with a rook.'], [41, 'Then the queen. If the king takes, it is dragged out into the open.'], [47, 'Checkmate by two bishops, with a little help from a pawn.']] },
  { name: 'Game of the Century', by: 'Fischer', year: 1956, side: 'b', vs: 'Byrne', white: 'Donald Byrne', black: 'Bobby Fischer', result: '0-1',
    intro: 'New York, 1956. Bobby Fischer is 13 years old and has the black pieces.',
    moves: '1. Nf3 Nf6 2. c4 g6 3. Nc3 Bg7 4. d4 O-O 5. Bf4 d5 6. Qb3 dxc4 7. Qxc4 c6 8. e4 Nbd7 9. Rd1 Nb6 10. Qc5 Bg4 11. Bg5 Na4 12. Qa3 Nxc3 13. bxc3 Nxe4 14. Bxe7 Qb6 15. Bc4 Nxc3 16. Bc5 Rfe8+ 17. Kf1 Be6 18. Bxb6 Bxc4+ 19. Kg1 Ne2+ 20. Kf1 Nxd4+ 21. Kg1 Ne2+ 22. Kf1 Nc3+ 23. Kg1 axb6 24. Qb4 Ra4 25. Qxb6 Nxd1 26. h3 Rxa2 27. Kh2 Nxf2 28. Re1 Rxe1 29. Qd8+ Bf8 30. Nxe1 Bd5 31. Nf3 Ne4 32. Qb8 b5 33. h4 h5 34. Ne5 Kg7 35. Kg1 Bc5+ 36. Kf1 Ng3+ 37. Ke1 Bb4+ 38. Kd1 Bb3+ 39. Kc1 Ne2+ 40. Kb1 Nc3+ 41. Kc1 Rc2#',
    notes: [[22, 'A startling offer. If White takes this knight, Black breaks through on e4.'], [34, 'The move that made the game famous: Fischer leaves his queen to be taken.'], [36, 'Now knight and bishop give check after check, picking up material on the way.'], [50, 'For the queen, Fischer has a rook, two bishops and a pawn, and all of them work together.'], [82, 'Checkmate, while White\'s queen looks on from b8.']] },
  { name: 'Kasparov\'s Immortal', by: 'Kasparov', year: 1999, side: 'w', white: 'Garry Kasparov', vs: 'Topalov', black: 'Veselin Topalov', result: '1-0',
    intro: 'Wijk aan Zee, 1999. Kasparov chases a king from one side of the board to the other.',
    moves: '1. e4 d6 2. d4 Nf6 3. Nc3 g6 4. Be3 Bg7 5. Qd2 c6 6. f3 b5 7. Nge2 Nbd7 8. Bh6 Bxh6 9. Qxh6 Bb7 10. a3 e5 11. O-O-O Qe7 12. Kb1 a6 13. Nc1 O-O-O 14. Nb3 exd4 15. Rxd4 c5 16. Rd1 Nb6 17. g3 Kb8 18. Na5 Ba8 19. Bh3 d5 20. Qf4+ Ka7 21. Rhe1 d4 22. Nd5 Nbxd5 23. exd5 Qd6 24. Rxd4 cxd4 25. Re7+ Kb6 26. Qxd4+ Kxa5 27. b4+ Ka4 28. Qc3 Qxd5 29. Ra7 Bb7 30. Rxb7 Qc4 31. Qxf6 Kxa3 32. Qxa6+ Kxb4 33. c3+ Kxc3 34. Qa1+ Kd2 35. Qb2+ Kd1 36. Bf1 Rd2 37. Rd7 Rxd7 38. Bxc4 bxc4 39. Qxh8 Rd3 40. Qa8 c3 41. Qa4+ Ke1 42. f4 f5 43. Kc1 Rd2 44. Qa7',
    notes: [[47, 'Kasparov gives up a rook to draw the king out.'], [49, 'And offers the second one straight away.'], [54, 'Black\'s king has been marched to a4, deep in White\'s half.'], [70, 'The king has now crossed the whole board, to White\'s back row.'], [71, 'The bishop attacks the queen, and taking it would let White force mate.'], [77, 'The smoke clears: White has a queen against a rook.'], [87, 'Topalov resigned here.']] },
  { name: 'Man against machine', by: 'Deep Blue', year: 1997, side: 'w', vs: 'Kasparov', white: 'Deep Blue', black: 'Garry Kasparov', result: '1-0',
    intro: 'New York, 1997. The last game of the match in which a computer first beat the reigning world champion.',
    moves: '1. e4 c6 2. d4 d5 3. Nc3 dxe4 4. Nxe4 Nd7 5. Ng5 Ngf6 6. Bd3 e6 7. N1f3 h6 8. Nxe6 Qe7 9. O-O fxe6 10. Bg6+ Kd8 11. Bf4 b5 12. a4 Bb7 13. Re1 Nd5 14. Bg3 Kc8 15. axb5 cxb5 16. Qd3 Bc6 17. Bf5 exf5 18. Rxe7 Bxe7 19. c4',
    notes: [[14, 'A famous slip: this lets White\'s knight crash in on e6.'], [15, 'The computer gives up the knight, and Black\'s king never finds a safe home.'], [35, 'Black\'s queen falls.'], [37, 'Kasparov resigned here, after only 19 moves, and lost the match.']] }
];
const DEMO_START = 800, DEMO_STEP = 800, DEMO_READ = 3000; // time before the first move (the intro stays up until the first note), on an ordinary move, and on one with a note
let demoT = null, demoAt = 0; // the timer while a demo is playing, and the move it has reached

function demoShow(on) { if (on && !$('demos').children.length) demoList(); $('demos').hidden = !on; if (on && $('demos').scrollIntoView) $('demos').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } // the Demo switch
function demoList() { // the buttons under it
  $('demos').innerHTML = DEMOS.map((d, i) => '<button type="button" class="btn-s" onclick="demoOpen(' + i + ')"><b>' + esc(d.name) + '</b><span>' + esc(d.by) + ', ' + d.year + '</span></button>').join('');
}
function demoOpen(i) {
  const d = DEMOS[i], g = anParse(d.moves);
  g.tags = { White: d.white, Black: d.black, Result: d.result };
  anSeq++; anEnter(g, d.side); S.demo = d; S.title = '🎬 ' + d.name; render(); demoPlay();
}
function demoPlay() { // carries on from the move on the board, or from the start once it is over
  const s = S; if (!s || !s.demo) return;
  clearTimeout(demoT); if (cur() >= s.moves.length) goPly(0);
  demoAt = cur();
  const next = () => { demoT = setTimeout(() => {
    if (S !== s) return demoStop(); // you left
    goPly(++demoAt); if (demoAt < s.moves.length) next(); else demoStop();
  }, demoAt === 0 ? DEMO_START : s.demo.notes.some(n => n[0] === demoAt) ? DEMO_READ : DEMO_STEP); };
  next(); demoBtn();
}
function demoStop() { clearTimeout(demoT); demoT = null; demoBtn(); }
function demoToggle() { if (demoT) demoStop(); else demoPlay(); }
function demoSync() { if (demoT && (!S.demo || cur() !== demoAt)) demoStop(); else if (!S.demo) $('navPlay').style.display = 'none'; } // on every repaint: stepping through it yourself pauses it
function demoBtn() {
  const b = $('navPlay'), on = !!(S && S.demo), t = demoT ? 'Pause' : 'Play'; b.style.display = on ? '' : 'none';
  b.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="' + (demoT ? 'M3 2h3.5v12H3zM9.5 2H13v12H9.5z' : 'M4 2l10 6-10 6z') + '"/></svg>'; b.title = t; b.setAttribute('aria-label', t);
}
function demoText(t) { // a review speaks to the player as "you"; here nobody watching is one
  if (!S || !S.demo) return t;
  return t.replace(/\b(your opponent|your|you)\b/gi, w => { const l = w.toLowerCase(), r = l === 'your opponent' ? S.demo.vs : S.demo.by + (l === 'your' ? '\'s' : ''); return w[0] === 'Y' ? r[0].toUpperCase() + r.slice(1) : r; });
}
function demoCard() { // the story so far, above the review
  if (!S || !S.demo) return '';
  const p = cur(), n = S.demo.notes.filter(x => x[0] <= p).pop();
  return '<div class="rvcard demo">' + (n ? '<b>' + rvNo(n[0] - 1) + ' ' + esc(S.moves[n[0] - 1]) + '</b>' + esc(n[1]) : esc(S.demo.intro)) + '</div>';
}
