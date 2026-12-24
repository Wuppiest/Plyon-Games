// Verschickt Mails über das Gmail-Konto von Plyon (SMTP mit TLS). Adresse und App-Passwort liegen als Secrets MAIL_USER und MAIL_PASS nur bei Cloudflare.
import { connect } from 'cloudflare:sockets';

const b64 = s => { let out = ''; for (const b of new TextEncoder().encode(s)) out += String.fromCharCode(b); return btoa(out); };
const folded = s => b64(s).replace(/.{76}(?=.)/g, '$&\r\n');
const word = s => `=?UTF-8?B?${b64(s)}?=`;
// Umlaute in der Domain schreibt SMTP anders (punycode), vor dem @ gehen sie nicht
const plain = a => { const at = a.lastIndexOf('@'), s = a.slice(0, at + 1) + new URL('http://' + a.slice(at + 1)).hostname; if (!/^[\x21-\x7e]+$/.test(s)) throw new Error('Diese Adresse geht nicht'); return s; };

export const ready = env => !!(env.MAIL_USER?.trim() && env.MAIL_PASS?.trim());

export async function send(env, { to, subject, text, html }) {
  const user = env.MAIL_USER.trim(), pass = env.MAIL_PASS.replace(/\s/g, ''), [host, port] = (env.MAIL_HOST || 'smtp.gmail.com:465').split(':'); // MAIL_HOST nur zum Testen
  const rcpt = plain(to), part = (type, body) => `--teil\r\nContent-Type: text/${type}; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${folded(body)}\r\n`;
  const message = [`From: Plyon Games <${user}>`, `To: <${rcpt}>`, `Subject: ${word(subject)}`, `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`, `Message-ID: <${crypto.randomUUID()}@${user.split('@')[1]}>`,
    'Auto-Submitted: auto-generated', 'MIME-Version: 1.0', 'Content-Type: multipart/alternative; boundary="teil"', '', part('plain', text) + part('html', html) + '--teil--'].join('\r\n');
  const socket = connect({ hostname: host, port: Number(port) }, { secureTransport: host === '127.0.0.1' ? 'off' : 'on' });
  const reader = socket.readable.getReader(), writer = socket.writable.getWriter(), dec = new TextDecoder(), enc = new TextEncoder();
  let buf = '', timer;
  // Eine Antwort kann mehrere Zeilen haben, die letzte hat nach der Nummer ein Leerzeichen
  const answer = async want => {
    for (let m; !(m = buf.match(/^(?:\d{3}-.*\r?\n)*(\d{3})(?: .*)?\r?\n/));) {
      const { value, done } = await reader.read();
      if (done) throw new Error('Verbindung abgebrochen');
      buf += dec.decode(value, { stream: true });
    }
    const all = buf.match(/^(?:\d{3}-.*\r?\n)*\d{3}(?: .*)?\r?\n/)[0], code = Number(all.trim().split('\n').at(-1).slice(0, 3));
    buf = buf.slice(all.length);
    if (code !== want) throw Object.assign(new Error(all.trim().slice(0, 300)), { smtp: code });
  };
  const say = async (line, want) => { await writer.write(enc.encode(line + '\r\n')); await answer(want); };
  const talk = async () => {
    await answer(220); await say('EHLO plyon', 250);
    await say('AUTH PLAIN ' + b64(`\0${user}\0${pass}`), 235);
    await say(`MAIL FROM:<${user}>`, 250); await say(`RCPT TO:<${rcpt}>`, 250); await say('DATA', 354);
    await say(message + '\r\n.', 250); // base64 und Kopfzeilen beginnen nie mit einem Punkt
    await writer.write(enc.encode('QUIT\r\n')).catch(() => {});
  };
  const work = talk(); work.catch(() => {}); // läuft nach dem Abbruch noch kurz weiter
  try { await Promise.race([work, new Promise((_, no) => { timer = setTimeout(() => no(new Error('Keine Antwort vom Mailserver')), 15_000); })]); }
  finally { clearTimeout(timer); socket.close().catch(() => {}); }
}

export function codeMail(to, code, kind) {
  const why = { login: 'Du wolltest dich gerade nicht anmelden? Dann kennt jemand dein Passwort. Ändere es in deinem Account.', new: 'Du hast keinen Plyon Account erstellt? Dann kannst du diese Mail löschen.', mail: 'Du wolltest deine E-Mail nicht ändern? Dann kannst du diese Mail löschen.' }[kind];
  const text = `Dein Code für Plyon Games: ${code}\n\nEr gilt 10 Minuten. Gib ihn niemandem weiter.\n\n${why}\n`;
  const html = `<div style="font:16px/1.5 system-ui,-apple-system,Segoe UI,sans-serif;color:#1d2529;max-width:440px;padding:8px"><p style="margin:0 0 4px">Dein Code für Plyon Games</p><p style="margin:0 0 16px;font-size:36px;font-weight:700;letter-spacing:6px">${code}</p><p style="margin:0 0 16px">Er gilt 10 Minuten. Gib ihn niemandem weiter.</p><p style="margin:0;color:#667">${why}</p></div>`;
  return { to, subject: `${code} ist dein Plyon Code`, text, html };
}
