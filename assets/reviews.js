// Sterne und Kommentare. Liegt noch nur im Browser. Für einen Server reicht es, diese Funktionen auf fetch
// umzustellen, sie sind deshalb schon asynchron. Ein Eintrag: { stars: 0-5, comments: [{ id, text, at }] }
const KEY = 'plyon.reviews';
export const LOCAL = true;

function all() {
  try { const v = JSON.parse(localStorage.getItem(KEY)); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; }
}
function change(game, fn) {
  const data = all(), r = { stars: 0, comments: [], ...data[game] };
  fn(r); data[game] = r;
  localStorage.setItem(KEY, JSON.stringify(data)); // wirft, wenn der Browser nicht speichern darf
  return r;
}

export async function getReview(game) { return { stars: 0, comments: [], ...all()[game] }; }
export async function setStars(game, stars) { return change(game, r => { r.stars = stars; }); }
export async function addComment(game, text) {
  return change(game, r => { r.comments = [{ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), text, at: Date.now() }, ...r.comments]; });
}
export async function removeComment(game, id) { return change(game, r => { r.comments = r.comments.filter(c => c.id !== id); }); }
