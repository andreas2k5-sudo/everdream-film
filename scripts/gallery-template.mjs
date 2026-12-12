export const galleryPage = () => [
  'Community gallery',
  'Share your Draconia artwork, vote for the picture of the week and curate your own private collage.',
  `<section class="gallery-hero"><div class="container gallery-hero-layout"><div>
    <h1>The picture <em>gallery.</em></h1>
    <p>Member artwork and Beyond Hogwarts’ daily Draconia pictures compete together. The entries with the most votes share first place when voting closes on Monday at 00:00 UTC.</p>
    <div class="button-row"><a href="#gallery-wall" class="button">See this week’s entries</a><a href="#share-picture" class="button button-ghost">Share a picture</a></div>
    </div><section id="gallery-result" class="gallery-result" aria-label="Weekly gallery standings" hidden></section>
  </div></section>
  <div class="gallery-page container" id="gallery-app">
    <section id="gallery-wall" aria-labelledby="gallery-wall-title">
      <div class="gallery-heading"><div><h2 id="gallery-wall-title">Vote for picture of the week</h2><p id="gallery-period">Choose a picture below and use its vote button.</p></div>
        <label id="gallery-week-label">Exhibition week<select id="gallery-week"><option value="">This week</option></select></label>
      </div>
      <nav class="gallery-tabs" aria-label="Gallery collections"><button type="button" data-collection="wall" aria-pressed="true">Weekly entries</button><button type="button" data-collection="collage" aria-pressed="false">My collage</button><a href="#daily-plates">Daily collection</a></nav>
      <section id="gallery-folders" class="gallery-folders" aria-label="Your private folders" hidden></section>
      <p id="gallery-folder-status" role="status" hidden></p>
      <div id="gallery-linked" hidden></div>
      <p id="gallery-intent" role="status" hidden></p>
      <p class="gallery-status" id="gallery-status" role="status">Opening the gallery…</p>
      <div class="gallery-grid" id="gallery-grid"></div>
      <details id="gallery-review" hidden><summary>Moderate daily entry reports</summary><div id="gallery-review-list"></div><a class="text-link" href="community.html">Review member picture reports in the forum</a></details>
      <button class="button button-ghost" id="gallery-more" type="button" hidden>Load more pictures</button>
    </section>
    <section id="share-picture" class="gallery-share" aria-labelledby="gallery-share-title">
      <div><h2 id="gallery-share-title">Hang your picture.</h2><p>Choose an image you have permission to publish. Your caption and picture will appear in this week's gallery and the Fan Art forum.</p><a class="text-link" href="achievements.html">Gallery achievements</a></div>
      <div><p id="gallery-signin"><a class="button" href="login.html?next=%2Fgallery">Sign in to share a picture</a></p>
      <form id="gallery-form" hidden>
        <label>Picture<input name="picture" type="file" accept="image/jpeg,image/png,image/webp" required></label>
        <small>JPG, PNG or WebP, up to 10 MB.</small>
        <label>Caption<textarea name="caption" rows="3" minlength="10" maxlength="1200" placeholder="Tell us what went into this picture…" required></textarea></label>
        <label>Image description <small>(optional)</small><input name="alt" maxlength="160" placeholder="Describe what someone would see"></label>
        <figure class="gallery-post-preview" id="gallery-post-preview" hidden><figcaption>Post preview</figcaption><div>
          <img id="gallery-preview" alt="" hidden><p id="gallery-preview-credit" class="gallery-credit"></p><p id="gallery-preview-caption" class="gallery-caption"></p>
        </div></figure>
        <button type="submit" class="button">Publish picture</button>
      </form><div id="gallery-upload-progress" hidden><progress id="gallery-upload-meter" max="4" value="0" aria-label="Picture publication progress"></progress></div><p id="gallery-form-status" role="status"></p></div>
    </section>
    <section id="daily-plates" aria-label="Daily collection"></section>
    <dialog id="gallery-dialog" class="gallery-dialog" aria-label="Enlarged gallery picture"><form method="dialog"><button class="button button-ghost">Close</button></form><p role="status"></p><img alt=""></dialog>
  </div>`
];
