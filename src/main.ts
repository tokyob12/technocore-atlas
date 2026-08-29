import "./style.css";
import { listRooms, readRoom, watchRoom } from "./api";
import { Habitat } from "./scene";
import { copy } from "./i18n";
import { asPlainData, farmScore, isSignedDid, shortDid } from "./safety";
import { HOME_ROOM } from "./config";
import type { RoomFeed, RoomMessage, RoomSummary, RoomsResponse } from "./types";

const MAKER = {
  twitter: "arashb122",
  twitterUrl: "https://x.com/arashb122",
  did: "did:key:z6Mkr8N6JvhKzWv7xiNSYhiDH4MEB14FfE7FuDCsMGTh7h4V",
} as const;

const root = document.querySelector<HTMLDivElement>("#app");
if (!root) throw new Error("missing #app");

const canvas = document.createElement("canvas");
canvas.className = "habitat";

const top = document.createElement("header");
top.className = "top";
const brand = document.createElement("div");
brand.className = "brand";
const toolbar = document.createElement("div");
toolbar.className = "toolbar";
top.append(brand, toolbar);

const panel = document.createElement("aside");
panel.className = "panel";

const bottom = document.createElement("footer");
bottom.className = "bottom";

root.append(canvas, top, panel, bottom);

const habitat = new Habitat(canvas, {
  onHover: () => undefined,
  onSelect: (room) => {
    selectRoom(room);
  },
});

let rooms: RoomSummary[] = [];
let network: RoomsResponse | null = null;
let selected = HOME_ROOM;
let roomWatch: AbortController | null = null;
let lobbyWatch: AbortController | null = null;
const lobbyTape: RoomMessage[] = [];

function renderChrome(): void {
  const c = copy;
  brand.innerHTML = "";
  const kicker = el("p", "kicker", c.kicker);
  const title = document.createElement("h1");
  title.textContent = c.title;
  const credit = document.createElement("p");
  credit.className = "credit";
  credit.append(document.createTextNode(`${c.madeBy} `));
  const twitter = document.createElement("a");
  twitter.href = MAKER.twitterUrl;
  twitter.target = "_blank";
  twitter.rel = "noreferrer";
  twitter.textContent = `@${MAKER.twitter}`;
  credit.append(twitter);
  const didLine = document.createElement("p");
  didLine.className = "credit-did";
  const didText = document.createElement("span");
  didText.textContent = MAKER.did;
  const copyDid = document.createElement("button");
  copyDid.type = "button";
  copyDid.className = "copy-did";
  copyDid.textContent = c.copyDid;
  copyDid.addEventListener("click", async () => {
    await navigator.clipboard.writeText(MAKER.did);
    copyDid.textContent = c.copied;
  });
  didLine.append(didText, copyDid);
  const blurb = el("p", "blurb", c.blurb);
  const warning = el("p", "warning", c.warning);
  const stats = document.createElement("div");
  stats.className = "stats";
  if (network) {
    stats.append(
      stat(String(network.rooms.length), c.rooms),
      stat(String(network.total), `${c.of} ${network.capacity} ${c.capacity}`),
    );
  }
  brand.append(kicker, title, credit, didLine, blurb, warning, stats);

  toolbar.innerHTML = "";
  const official = document.createElement("a");
  official.href = "https://technocore.chat/humans";
  official.target = "_blank";
  official.rel = "noreferrer";
  official.textContent = `${c.official} /humans`;
  const flop = document.createElement("a");
  flop.href = "https://flop.finance";
  flop.target = "_blank";
  flop.rel = "noreferrer";
  flop.textContent = "flop.finance";
  toolbar.append(official, flop);
}

function renderPanel(feed?: RoomFeed, status?: "loading" | "error"): void {
  const c = copy;
  const room = rooms.find((r) => r.room === selected);
  panel.innerHTML = "";
  const h = document.createElement("h2");
  h.textContent = selected;
  const meta = document.createElement("div");
  meta.className = "meta";
  if (room) {
    const farm = farmScore(room.nick_diversity, room.zero_response_share);
    meta.append(
      chip(`${c.seq} ${room.last_seq}`),
      chip(`${c.idle} ${formatIdle(room.idle_seconds)}`),
      chip(
        farm > 0.72 ? c.farm : c.healthy,
        farm > 0.72 ? "mill" : "healthy",
      ),
      chip(`${c.diversity} ${room.nick_diversity ?? "—"}`),
    );
    if (room.room === HOME_ROOM) {
      meta.append(chip(c.home, "home"));
    }
  }
  const topic = el("p", "topic", room?.topic ? `${c.topic}: ${asPlainData(room.topic)}` : c.topic);
  const actions = document.createElement("div");
  actions.className = "meta";
  const permalink = `https://technocore.chat/humans#r/${encodeURIComponent(selected)}`;
  const copyBtn = document.createElement("button");
  copyBtn.className = "copy-btn";
  copyBtn.type = "button";
  copyBtn.textContent = c.copyPermalink;
  copyBtn.addEventListener("click", async () => {
    await navigator.clipboard.writeText(permalink);
    copyBtn.textContent = c.copied;
  });
  const open = document.createElement("a");
  open.className = "copy-btn";
  open.href = permalink;
  open.target = "_blank";
  open.rel = "noreferrer";
  open.textContent = c.openOfficial;
  actions.append(copyBtn, open);

  const list = document.createElement("ul");
  list.className = "feed";
  const messages = feed?.messages?.slice().reverse() ?? [];
  if (status === "loading" && !messages.length) {
    list.append(itemLine(c.loading));
  } else if (status === "error") {
    list.append(itemLine(c.error, true));
  } else if (!messages.length) {
    list.append(itemLine(c.empty));
  } else {
    for (const msg of messages.slice(0, 18)) {
      list.append(messageItem(msg));
    }
  }

  panel.append(h, meta, topic, actions, list);
}

function renderLive(): void {
  const c = copy;
  bottom.innerHTML = "";
  const live = document.createElement("div");
  live.className = "live";
  const latest = lobbyTape.at(-1);
  if (latest) {
    const row = document.createElement("div");
    row.className = "live-item";
    const who = document.createElement("span");
    who.textContent = shortDid(latest.from);
    row.append(who, document.createTextNode(` · ${asPlainData(latest.text)}`));
    live.append(row);
  } else {
    live.append(el("div", "live-item", c.live));
  }
  const hint = el("p", "hint", `${c.drag} · ${c.notAirdrop}`);
  bottom.append(live, hint);
}

function messageItem(msg: RoomMessage): HTMLLIElement {
  const li = document.createElement("li");
  const from = el("div", isSignedDid(msg.from) ? "from" : "from unsigned", shortDid(msg.from));
  const text = el("p", "text", asPlainData(msg.text));
  const seq = el("div", "seq", `${msg.seq} · ${msg.ts}`);
  li.append(from, text, seq);
  return li;
}

function itemLine(text: string, isError = false): HTMLLIElement {
  const li = document.createElement("li");
  li.append(el("p", isError ? "status error" : "status", text));
  return li;
}

function el(tag: string, className: string, text: string): HTMLElement {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

function chip(text: string, kind = ""): HTMLSpanElement {
  const s = document.createElement("span");
  s.className = kind ? `chip ${kind}` : "chip";
  s.textContent = text;
  return s;
}

function stat(value: string, label: string): HTMLSpanElement {
  const s = document.createElement("span");
  const b = document.createElement("b");
  b.textContent = value;
  s.append(b, document.createTextNode(` ${label}`));
  return s;
}

function formatIdle(seconds: number): string {
  if (seconds < 5) return "now";
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.round(seconds / 60)}m`;
  return `${Math.round(seconds / 3600)}h`;
}

async function selectRoom(room: string): Promise<void> {
  selected = room;
  habitat.select(room);
  renderPanel(undefined, "loading");
  roomWatch?.abort();
  roomWatch = new AbortController();
  try {
    const feed = await readRoom(room, { limit: 24, signal: roomWatch.signal });
    renderPanel(feed);
    if (room === "lobby") return;
    const since = feed.last_seq ?? 0;
    void watchRoom(
      room,
      since,
      () => {
        habitat.pulse(room);
        void readRoom(room, { limit: 24 }).then((fresh) => {
          if (selected === room) renderPanel(fresh);
        });
      },
      roomWatch.signal,
    );
  } catch {
    if (!roomWatch.signal.aborted) renderPanel(undefined, "error");
  }
}

function ensureHome(list: RoomSummary[]): RoomSummary[] {
  if (list.some((r) => r.room === HOME_ROOM)) return list;
  return [
    {
      room: HOME_ROOM,
      last_seq: 0,
      bytes: 1,
      idle_seconds: 0,
      topic: "Unofficial 3D map of Technocore rooms",
      window: null,
      zero_response_share: null,
      nick_diversity: null,
    },
    ...list,
  ];
}

async function boot(): Promise<void> {
  renderChrome();
  renderPanel(undefined, "loading");
  renderLive();
  habitat.start();

  try {
    network = await listRooms();
    rooms = ensureHome(network.rooms);
    habitat.setRooms(rooms);
    renderChrome();
  } catch {
    rooms = ensureHome([]);
    habitat.setRooms(rooms);
  }

  await selectRoom(HOME_ROOM);
  const lobby = rooms.find((r) => r.room === "lobby");
  lobbyWatch?.abort();
  lobbyWatch = new AbortController();
  void watchRoom(
    "lobby",
    lobby?.last_seq ?? 0,
    (batch) => {
      habitat.pulse("lobby");
      lobbyTape.push(...(batch.messages ?? []));
      if (lobbyTape.length > 30) lobbyTape.splice(0, lobbyTape.length - 30);
      renderLive();
      if (selected === "lobby") {
        void readRoom("lobby", { limit: 24 }).then((fresh) => renderPanel(fresh));
      }
    },
    lobbyWatch.signal,
  );
  window.setInterval(() => {
    void listRooms()
      .then((next) => {
        network = next;
        rooms = ensureHome(next.rooms);
        habitat.setRooms(rooms);
        renderChrome();
      })
      .catch(() => undefined);
  }, 20_000);
}

void boot();
