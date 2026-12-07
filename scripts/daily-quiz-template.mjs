export const dailyQuizPage = () => [
  'The Daily Five', 'Five daily questions about the Harry Potter books. Answer each of the 500 correctly to complete your collection.',
  `<section class="daily-quiz-hero"><div class="container">
    <p class="eyebrow">THE DRACONIA QUIZ</p><h1>The Daily Five</h1>
    <p>Five questions about the seven Harry Potter novels. At least three are new to you each day while three unseen questions remain. Expect spoilers across all seven books.</p>
  </div></section>
  <div class="container daily-quiz-layout">
    <section class="daily-quiz-game" aria-labelledby="daily-quiz-title"><h2 id="daily-quiz-title">Today’s questions</h2>
      <p class="small-note" role="status" id="daily-quiz-status">Loading today’s quiz…</p>
      <div id="daily-quiz-round"></div><noscript>Enable JavaScript to play the daily quiz.</noscript>
    </section>
    <aside class="daily-quiz-record"><h2>Your question collection</h2>
      <p><strong id="daily-quiz-coverage">—</strong> / 500 answered correctly</p>
      <progress id="daily-quiz-progress" value="0" max="500" aria-label="Different questions answered correctly"></progress>
      <dl><div><dt>Days with a correct answer</dt><dd id="daily-quiz-finished">—</dd></div><div><dt>Perfect scores</dt><dd id="daily-quiz-perfect">—</dd></div></dl>
      <p>Each different question counts once, the first time you answer it correctly. Missed questions can come back in a later round. Master all 500 to earn The Living Encyclopaedia.</p>
      <a class="text-link" href="achievements.html">See achievements</a>
      <p class="small-note">A new set opens at midnight UTC.</p>
    </aside>
  </div>`
];
