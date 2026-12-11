// Fernbedienung: Ein Smartphone im selben Netz darf die laufende Präsentation steuern – nach einer Kopplung, die die Lehrkraft
// am Computer öffnet. Kopplung: zufälliger Einmal-Schlüssel (im QR-Code) oder sechsstelliger Einmal-Code, kurz gültig, für ein Gerät.
// Danach weist sich das Gerät mit einem langen Zufallsgeheimnis aus; es gilt bis zum Trennen bzw. Ende der Präsentation.
import crypto from 'node:crypto';

export const REMOTE_TTL = 3 * 60 * 1000, REMOTE_TRIES = 5, REMOTE_TRIES_ALL = 40;
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

export function createRemote({ now = Date.now } = {}) {
  let offer = null; // { key, code, until, tries (alle Fehlversuche), by (Fehlversuche je Gerät) }
  let secret = null;
  return {
    // Kopplung öffnen (eine frühere offene Kopplung verfällt)
    open() {
      offer = { key: crypto.randomBytes(18).toString('base64url'), code: String(crypto.randomInt(0, 1000000)).padStart(6, '0'), until: now() + REMOTE_TTL, tries: 0, by: new Map() };
      return { key: offer.key, code: offer.code, ttl: REMOTE_TTL };
    },
    // Schlüssel oder Code einlösen: liefert das Geheimnis des Geräts. Ein vorher gekoppeltes Gerät verliert damit den Zugang.
    // who: Adresse des Geräts. Fehlversuche zählen je Gerät – ein fremdes Gerät im Netz kann die Kopplung der Lehrkraft
    // nicht mehr durch falsche Codes ungültig machen. Gegen Durchprobieren über viele Adressen: Nach REMOTE_TRIES_ALL
    // Fehlversuchen insgesamt gilt nur noch der lange Schlüssel aus dem QR-Code, der sechsstellige Code nicht mehr.
    pair(value, who = '') {
      if (!offer || now() > offer.until) { offer = null; return { ok: false, error: 'expired' }; }
      const v = String(value ?? '').trim().slice(0, 80), id = String(who || ''), mine = offer.by.get(id) || 0;
      if (mine >= REMOTE_TRIES) return { ok: false, error: 'locked' };
      if (same(v, offer.key) || (offer.code && same(v.replace(/\s/g, ''), offer.code))) {
        offer = null; secret = crypto.randomBytes(32).toString('base64url');
        return { ok: true, secret };
      }
      if (offer.by.size < 500 || offer.by.has(id)) offer.by.set(id, mine + 1);
      if (++offer.tries >= REMOTE_TRIES_ALL) offer.code = '';
      if (mine + 1 >= REMOTE_TRIES) return { ok: false, error: 'locked' };
      return { ok: false, error: 'wrong', left: REMOTE_TRIES - mine - 1 };
    },
    check: (s) => !!secret && typeof s === 'string' && same(s, secret),
    close() { offer = null; secret = null; },
    get paired() { return !!secret; },
  };
}
