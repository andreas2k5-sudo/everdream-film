import {catalog} from '../src/arcade/catalog.js';
export const arcadePage=()=>['The Arcade','Play three Draconia games, challenge your friends and earn marks for your member collection.',`
<div class="arcade-shell container">
<section id="arcade-lobby" aria-labelledby="arcade-title">
  <header class="arcade-intro"><p class="eyebrow">DRACONIA GAMES</p><h1 id="arcade-title">The <em>Arcade</em></h1>
    <p>Slip past the lanterns, shatter an enchanted window or recall ten runes. Pick your challenge.</p></header>
  <div class="arcade-cards">${Object.entries(catalog).map(([id,g])=>`<article class="arcade-card theme-${id}"><a href="games.html?game=${id}" aria-label="Play ${g.name}"><figure><img src="assets/arcade/${id}.webp" width="960" height="640" alt="${g.alt}"></figure><div class="arcade-card-body"><span class="arcade-kind">${g.kind} · ${g.cycle}</span><h2>${g.name}</h2><p>${g.description}</p><span class="arcade-play">Play ${g.name}</span></div></a></article>`).join('')}</div>
  <p class="arcade-footnote">Play as a guest. Log in to keep your best runs, earn achievements and compete on the boards.</p>
</section>
<section id="arcade-room" hidden aria-labelledby="game-title">
  <nav aria-label="Games" class="arcade-back"><a href="games.html">All games</a><span aria-hidden="true">/</span><span id="crumb"></span></nav>
  <header class="room-heading"><div><p class="eyebrow" id="game-cycle"></p><h1 id="game-title"></h1></div><a href="#arcade-board">Leaderboard</a></header>
  <p id="objective"></p>
  <div class="trial-layout"><div class="trial-main"><div class="stage" id="stage"><canvas width="800" height="480" tabindex="0" id="game-screen" aria-label="Game field"></canvas>
    <div class="stage-cover" id="stage-cover"><img id="stage-art" alt=""><div><h2 id="stage-heading"></h2><button class="arcade-primary" id="start" type="button">Start run</button><button type="button" class="arcade-secondary" id="restart" hidden>Start over</button></div></div></div>
    <div class="run-bar"><strong id="hud"></strong><button class="arcade-secondary" id="pause" hidden type="button">Pause</button></div>
    <div class="arcade-controls" aria-label="Game controls">
      <button type="button" data-mask="8" aria-label="Left">←</button><button type="button" data-mask="1" aria-label="Up">↑</button>
      <button type="button" data-mask="4" aria-label="Down">↓</button><button type="button" data-mask="2" aria-label="Right">→</button></div>
    <p class="sr-only" id="rune-voice" role="status" aria-live="polite" aria-atomic="true"></p><p id="controls-copy"></p><p id="play-status" role="status"></p>
    <section id="run-result" class="run-result" hidden aria-labelledby="result-title"><h2 id="result-title">Your result</h2><p id="result-value"></p><p id="save-status" role="status"></p><div id="save-actions"></div><button class="arcade-secondary" type="button" id="again">Play again</button></section>
  </div><aside class="trial-side" id="arcade-board"><p class="eyebrow" id="board-cycle"></p><h2>Leaderboard</h2><p id="board-period"></p><p id="board-rule"></p><p id="self-rank"></p>
    <div id="board-rows" aria-live="polite"></div><div class="board-actions"><button type="button" id="previous" hidden>Previous</button><button type="button" id="next" hidden>Next</button><button type="button" id="refresh-board">Refresh</button></div>
    <div class="arcade-marks"><h3>Game achievements</h3><ul id="game-marks"></ul><a href="achievements.html#achievement-library">Achievement collection</a></div>
  </aside></div>
</section><noscript>Enable JavaScript to play the games.</noscript></div>`];
