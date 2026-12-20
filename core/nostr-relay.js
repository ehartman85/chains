/**
 * Zero-cost Nostr relay sync for Soulbound-gated AES-256-GCM encrypted pool chats.
 * Relays only ever receive opaque ciphertext tagged with a SHA-256 hashed room ID.
 */
export const DEFAULT_RELAYS = [
  'wss://relay.damus.io',
  'wss://nos.lol',
  'wss://relay.primal.net'
];

let nostrLibPromise = null;

async function getNostrLib() {
  if (!nostrLibPromise) {
    nostrLibPromise = import('https://esm.sh/nostr-tools@2.10.4').catch(() => null);
  }
  return nostrLibPromise;
}

function getOrCreateEphemeralKey(nostr) {
  const stored = localStorage.getItem('idox-nostr-sk-hex');
  if (stored && stored.length === 64) {
    return Uint8Array.from(stored.match(/.{2}/g).map((b) => parseInt(b, 16)));
  }
  const sk = nostr.generateSecretKey();
  const hex = Array.from(sk).map((b) => b.toString(16).padStart(2, '0')).join('');
  localStorage.setItem('idox-nostr-sk-hex', hex);
  return sk;
}

export async function hashRoomTag(daoId, poolId) {
  const data = new TextEncoder().encode(`idox-dao-pool-v1:${daoId}:${poolId}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  const hex = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
  return `idox-${hex.slice(0, 24)}`;
}

export function createPoolRelayClient(relays = DEFAULT_RELAYS) {
  const sockets = new Map(); // url -> WebSocket
  const seenIds = new Set();
  let activeSubId = null;
  let activeRoomTag = null;
  let onMessageCb = null;
  let onStatusCb = null;

  function emitStatus() {
    if (!onStatusCb) return;
    let connected = 0;
    for (const ws of sockets.values()) {
      if (ws.readyState === WebSocket.OPEN) connected++;
    }
    onStatusCb({ connected, total: relays.length });
  }

  function sendSub(ws) {
    if (!activeRoomTag || ws.readyState !== WebSocket.OPEN) return;
    const subId = `sub-${activeRoomTag.slice(-10)}`;
    activeSubId = subId;
    ws.send(JSON.stringify(['REQ', subId, { kinds: [42], '#t': [activeRoomTag], limit: 60 }]));
  }

  function connectAll() {
    for (const url of relays) {
      if (sockets.has(url) && sockets.get(url).readyState <= 1) continue;
      try {
        const ws = new WebSocket(url);
        sockets.set(url, ws);

        ws.onopen = () => {
          emitStatus();
          sendSub(ws);
        };
        ws.onclose = () => emitStatus();
        ws.onerror = () => emitStatus();
        ws.onmessage = (evt) => {
          try {
            const msg = JSON.parse(evt.data);
            if (msg[0] !== 'EVENT' || !msg[2]) return;
            const ev = msg[2];
            if (seenIds.has(ev.id)) return;
            seenIds.add(ev.id);
            const parsed = JSON.parse(ev.content);
            if (parsed && parsed.v === 1 && parsed.iv && parsed.ct && onMessageCb) {
              onMessageCb({
                id: ev.id,
                sender: parsed.sender || 'Member',
                at: new Date((ev.created_at || Math.floor(Date.now() / 1000)) * 1000).toISOString(),
                iv: parsed.iv,
                ct: parsed.ct,
                viaNostr: true
              });
            }
          } catch (_) {}
        };
      } catch (_) {}
    }
  }

  return {
    subscribe(roomTag, onMessage, onStatus) {
      // Close previous subscription if switching rooms
      if (activeSubId) {
        for (const ws of sockets.values()) {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify(['CLOSE', activeSubId]));
          }
        }
      }
      activeRoomTag = roomTag;
      onMessageCb = onMessage;
      onStatusCb = onStatus;
      seenIds.clear();
      connectAll();
      for (const ws of sockets.values()) sendSub(ws);
      emitStatus();
    },

    async publish(roomTag, encryptedPayload) {
      const nostr = await getNostrLib();
      if (!nostr) return { ok: false, reason: 'Offline (saved locally)' };
      const sk = getOrCreateEphemeralKey(nostr);
      const event = nostr.finalizeEvent({
        kind: 42,
        created_at: Math.floor(Date.now() / 1000),
        tags: [['t', roomTag]],
        content: JSON.stringify({ v: 1, ...encryptedPayload })
      }, sk);

      seenIds.add(event.id);
      let sent = 0;
      for (const ws of sockets.values()) {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify(['EVENT', event]));
          sent++;
        }
      }
      return { ok: sent > 0, id: event.id, sent };
    },

    disconnect() {
      for (const ws of sockets.values()) {
        try { ws.close(); } catch (_) {}
      }
      sockets.clear();
      emitStatus();
    }
  };
}
