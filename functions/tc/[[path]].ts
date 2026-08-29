const ALLOWED = new Set(["/rooms", "/r/events", "/config"]);
const ROOM = /^\/r\/[a-z0-9][a-z0-9_-]{0,47}$/;

export async function onRequest(context: { request: Request }): Promise<Response> {
  if (context.request.method !== "GET" && context.request.method !== "HEAD") {
    return new Response("method not allowed", { status: 405 });
  }

  const incoming = new URL(context.request.url);
  const dest = new URL("https://technocore.chat");
  dest.pathname = incoming.pathname.replace(/^\/tc/, "") || "/";
  dest.search = incoming.search;

  if (!ALLOWED.has(dest.pathname) && !ROOM.test(dest.pathname)) {
    return new Response("blocked", { status: 403 });
  }

  return fetch(dest.toString(), {
    headers: { Accept: "application/json" },
  });
}
