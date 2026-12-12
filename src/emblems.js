const shapes={
 serpent:'<path d="M53 19c-17-10-37 0-28 15 7 11 31 5 31 22 0 15-24 19-33 9m30-46-9 1 4 6M26 30c6-4 14-1 19 3M35 55c-5 7-1 13 6 13"/><circle cx="48" cy="21" r="1"/>',
 crest:'<path d="M40 11 61 19v23c0 16-21 27-21 27S19 58 19 42V19Zm-10 14h10c17 0 17 27 0 27H30m5-27v27"/>',
 moon:'<path d="M51 16a27 27 0 1 0 12 41A27 27 0 0 1 51 16Z"/><path d="m56 29 2 5 5 2-5 2-2 5-2-5-5-2 5-2Zm8-15v7m-3-3h6"/>',
 book:'<path d="M14 23c11-5 19-3 26 3 7-6 15-8 26-3v37c-11-5-19-3-26 3-7-6-15-8-26-3Zm26 3v37M21 32c5-1 9 0 13 2m-13 7c5-1 9 0 13 2m12-9c4-2 8-3 13-2m-13 11c4-2 8-3 13-2"/><path d="M11 28v37c11-5 21-1 29 3 8-4 18-8 29-3V28"/>',
 star:'<path d="m40 11 8 21 21 8-21 8-8 21-8-21-21-8 21-8Z"/><path d="m40 25 4 11 11 4-11 4-4 11-4-11-11-4 11-4ZM19 19l7 7m28 28 7 7M61 19l-7 7M26 54l-7 7"/>',
 quill:'<path d="M21 66 58 15c-26-2-34 11-33 29l6 8c14-1 28-14 27-37M29 36l10 4m-13 5 8 5m9-22 8 3M18 67h42"/>',
 castle:'<path d="M18 63V30h14v33m16 0V30h14v33M14 30l11-16 11 16m8 0 11-16 11 16M32 40h16M35 63V52a5 5 0 0 1 10 0v11M12 63h56M22 38h6m24 0h6M22 48h6m24 0h6M25 14V8h9l-9 5"/>',
 archive:'<path d="M17 25h46v39H17Zm-3-10h52v10H14ZM34 35h12v8H34ZM28 54h24M22 19h36"/><path d="m40 4 2 4 4 2-4 2-2 4-2-4-4-2 4-2Z"/>'
};
export const sigil=name=>`<span class="badge-sigil" aria-hidden="true"><svg viewBox="0 0 80 80" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">${shapes[name]||shapes.star}</svg></span>`;
