import { Component, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import QRCode from "qrcode";
import "@fontsource/mitr/400.css";
import "@fontsource/mitr/500.css";
import "@fontsource/mitr/600.css";
import "@fontsource/mitr/700.css";
import "@fontsource/chonburi/400.css";
import type { GameAction } from "@siamsetthi/rules";
import { ROOM_GONE } from "@siamsetthi/shared";
import { sound } from "./audio";
import { Director, type View } from "./director";
import { Lobby } from "./hud/Lobby";
import { AssetsPanel, ManagePanel, MenuPanel, ResumePanel, RulesPanel, SettingsPanel, TradePanel } from "./hud/Panels";
import { BannerView, Table, Winner, actorOf, type PanelName } from "./hud/Table";
import { useRemote } from "./hud/remote";
import { connectHost } from "./net";
import { loadSettings, saveSettings, type TvSettings } from "./settings";
import { detectQuality } from "./world/quality";
import { World } from "./world/world";
import "@siamsetthi/shared/src/ui.css";
import "./styles.css";

const ROOM_KEY = "siamsetthi.tv.room";
/** Set just before we reload ourselves, so the game carries on without asking. */
const CONTINUE_KEY = "siamsetthi.tv.continue";
const host = connectHost();
const { link } = host;

interface SavedRoom {
  roomCode: string;
  hostKey: string;
}

function savedRoom(): SavedRoom | null {
  try {
    const saved = JSON.parse(localStorage.getItem(ROOM_KEY) ?? "null") as SavedRoom | null;
    return saved?.hostKey ? saved : null;
  } catch {
    return null;
  }
}

/** The HUD is laid out on a 1920×1080 stage and scaled to whatever the TV reports. */
function useStageScale(zoom: number): number {
  const fit = useCallback(() => Math.min(innerWidth / 1920, innerHeight / 1080) * zoom, [zoom]);
  const [scale, setScale] = useState(fit);
  useEffect(() => {
    const update = () => setScale(fit());
    update();
    addEventListener("resize", update);
    return () => removeEventListener("resize", update);
  }, [fit]);
  return scale;
}

function App() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const world = useRef<World | null>(null);
  const [ready, setReady] = useState(false);
  const [failure, setFailure] = useState("");
  const [view, setView] = useState<View | null>(null);
  const [connected, setConnected] = useState(false);
  const [skew, setSkew] = useState(0);
  const [settings, setSettings] = useState<TvSettings>(loadSettings);
  const [panel, setPanel] = useState<PanelName | null>(null);
  const [asking, setAsking] = useState(false);
  const [qr, setQr] = useState("");
  const [network, setNetwork] = useState(0);
  const [stats, setStats] = useState("");
  const scale = useStageScale(settings.zoom);
  const state = view?.state ?? null;
  const roomCode = state?.roomCode ?? "";

  /* the 3D world, then the connection that feeds it */
  useEffect(() => {
    let gone = false;
    const quality = settings.quality === "auto" ? detectQuality() : settings.quality;
    World.create(canvas.current!, { quality, onCue: (cue, strength) => sound.play(cue, strength) })
      .then((created) => {
        if (gone) return created.dispose();
        world.current = created;
        created.setCinematic(settings.cinematic);
        const director = new Director(created, setView);
        (window as unknown as { SIAM: unknown }).SIAM = { world: created, host, director };

        const enter = (saved: SavedRoom | null) => (saved ? link.emit("resumeRoom", saved) : link.emit("createRoom"));
        link.on("roomCreated", ({ roomCode: code, hostKey, state: s, now }) => {
          localStorage.setItem(ROOM_KEY, JSON.stringify({ roomCode: code, hostKey }));
          setSkew(now - Date.now());
          director.receive(s);
          link.emit("hostSetPace", { roomCode: code, pace: loadSettings().pace });
        });
        link.on("roomState", ({ state: s, now }) => {
          setSkew(now - Date.now());
          director.receive(s);
        });
        link.on("errorMessage", (message) => {
          if (message !== ROOM_GONE) return console.warn(message);
          localStorage.removeItem(ROOM_KEY);
          link.emit("createRoom");
        });
        link.onStatus((up) => {
          setConnected(up);
          if (!up) return;
          // The app was reopened with a game on the table: ask before the clock starts running again.
          const unfinished = host.mode === "tv" && savedPlaying() && !sessionStorage.getItem(CONTINUE_KEY);
          sessionStorage.removeItem(CONTINUE_KEY);
          if (unfinished) setAsking(true);
          else enter(savedRoom());
        });
        setReady(true);
      })
      .catch((error: Error) => setFailure(error.message));
    return () => {
      gone = true;
      world.current?.dispose();
    };
    // The world is built once; quality changes reload the page.
  }, []);

  useEffect(() => {
    // A TV has no mouse, so show where the remote is from the first frame.
    if (host.mode === "tv") document.documentElement.dataset.remote = "on";
    sound.unlock();
    host.onNetwork(() => setNetwork((n) => n + 1));
    host.onPause((paused) => (paused ? sound.suspend() : sound.unlock()));
  }, []);

  const joinUrl = useMemo(() => (roomCode ? host.joinUrl(roomCode) : ""), [roomCode, network]);
  useEffect(() => {
    setQr("");
    if (joinUrl) void QRCode.toDataURL(joinUrl, { margin: 1, width: 640, color: { dark: "#2a0d1c", light: "#fff6e2" } }).then(setQr);
  }, [joinUrl]);

  const reload = useRef(0);
  const update = (patch: Partial<TvSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    saveSettings(next);
    if (!patch.quality) return;
    // Wait for the last press, so cycling through the levels reloads once.
    clearTimeout(reload.current);
    sessionStorage.setItem(CONTINUE_KEY, "1");
    reload.current = window.setTimeout(() => location.reload(), 900);
  };
  useEffect(() => sound.set(settings), [settings.sound, settings.music]);
  useEffect(() => world.current?.setCinematic(settings.cinematic), [settings.cinematic, ready]);
  useEffect(() => {
    if (roomCode) link.emit("hostSetPace", { roomCode, pace: settings.pace });
  }, [settings.pace]);

  const phase = state?.phase;
  const tense = Boolean(state?.auction);
  useEffect(() => sound.setMood(phase === "playing" ? (tense ? "tense" : "play") : "lobby"), [phase, tense]);
  const crowd = state?.players.length ?? 0;
  const lastCrowd = useRef(0);
  useEffect(() => {
    if (phase === "lobby" && crowd > lastCrowd.current) sound.play("join");
    lastCrowd.current = crowd;
  }, [crowd, phase]);

  useEffect(() => {
    if (panel !== "settings") return;
    const read = () => {
      const s = world.current?.stats();
      if (s) setStats(`${{ lite: "ประหยัด", balanced: "กลาง", high: "สูง", ultra: "สูงสุด" }[s.quality]} · ${s.fps} ภาพ/วินาที`);
    };
    read();
    const id = setInterval(read, 1000);
    return () => clearInterval(id);
  }, [panel]);

  const send = useCallback((playerId: string, action: GameAction) => link.emit("playerAction", { roomCode, playerId, action }), [roomCode]);
  const actor = state ? actorOf(state) : null;
  const me = actor?.isLocal && !view?.busy ? actor : null;
  // Someone else's move began while a personal panel was open.
  useEffect(() => {
    if ((panel === "manage" || panel === "trade") && actor && !actor.isLocal) setPanel(null);
  }, [panel, actor?.id]);

  const back = () => {
    if (asking) return true;
    const cancel = document.querySelector<HTMLButtonElement>("[data-panel] .btn.quiet");
    if (cancel) return cancel.click(), true;
    if (phase === "playing") return setPanel("menu"), true;
    return false;
  };
  useRemote(back);
  useEffect(() => host.onBack(back));

  const reset = () => {
    setPanel(null);
    link.emit("hostResetGame", { roomCode });
  };

  return (
    <>
      <canvas ref={canvas} />
      <div className="stage" style={{ transform: `translate(-50%, -50%) scale(${scale})` }}>
        {state && view && phase === "lobby" ? (
          <Lobby
            state={state}
            qr={qr}
            joinUrl={joinUrl}
            connected={connected}
            act={{
              start: () => link.emit("hostStartGame", { roomCode }),
              addBot: () => link.emit("hostAddBot", { roomCode }),
              addLocal: (c) => link.emit("hostAddLocal", { roomCode, name: "", token: c.emoji, color: c.color, avatar: c.key }),
              remove: (playerId) => link.emit("hostRemovePlayer", { roomCode, playerId }),
              rounds: (maxRounds) => link.emit("hostSetRounds", { roomCode, maxRounds }),
              open: setPanel
            }}
          />
        ) : null}
        {state && view && (phase === "playing" || (phase === "finished" && view.busy)) ? (
          <Table view={view} skew={skew} send={send} open={setPanel} qr={qr} connected={connected} />
        ) : null}
        {state && view && phase === "finished" && !view.busy ? <Winner state={state} again={reset} lobbyLabel="เล่นอีกรอบ" /> : null}
        {view ? <BannerView banner={view.banner} /> : null}

        {panel === "menu" ? <MenuPanel onClose={() => setPanel(null)} open={setPanel} restart={reset} exit={host.exit} /> : null}
        {panel === "settings" ? <SettingsPanel settings={settings} update={update} stats={stats} onClose={() => setPanel(null)} /> : null}
        {panel === "rules" ? <RulesPanel maxRounds={state?.maxRounds ?? 0} onClose={() => setPanel(null)} /> : null}
        {panel === "assets" && state ? <AssetsPanel state={state} onClose={() => setPanel(null)} /> : null}
        {panel === "manage" && state && me ? <ManagePanel state={state} me={me} send={send} onClose={() => setPanel(null)} /> : null}
        {panel === "trade" && state && me ? <TradePanel state={state} me={me} send={send} onClose={() => setPanel(null)} /> : null}

        {asking ? (
          <ResumePanel
            onResume={() => {
              setAsking(false);
              link.emit("resumeRoom", savedRoom()!);
            }}
            onNew={() => {
              setAsking(false);
              localStorage.removeItem(ROOM_KEY);
              link.emit("createRoom");
            }}
          />
        ) : null}
        {!state && !asking ? (
          <div className="splash">
            <h1>เศรษฐีสยาม</h1>
            <p>{failure ? `เปิดกราฟิก 3 มิติไม่ได้: ${failure}` : ready && !connected ? "กำลังต่อเซิร์ฟเวอร์เกม…" : "กำลังสร้างเมือง…"}</p>
          </div>
        ) : null}
      </div>
    </>
  );
}

/** Is there a saved game in progress for the room we remember? */
function savedPlaying(): boolean {
  try {
    const saved = JSON.parse(localStorage.getItem("siamsetthi.tv.saved-room") ?? "null") as { room: { state: { phase: string; roomCode: string } } } | null;
    return saved?.room.state.phase === "playing" && saved.room.state.roomCode === savedRoom()?.roomCode;
  } catch {
    return false;
  }
}

/** Nobody has a keyboard at the TV: if the screen ever breaks, reload and carry on with the same game. */
class Recover extends Component<{ children: ReactNode }, { broken: boolean }> {
  state = { broken: false };
  static getDerivedStateFromError() {
    return { broken: true };
  }
  componentDidCatch(error: Error) {
    console.error("screen broke", error);
    const last = Number(sessionStorage.getItem("siamsetthi.tv.recovered") ?? 0);
    if (Date.now() - last < 20_000) return; // broke again straight away: reloading won't help
    sessionStorage.setItem("siamsetthi.tv.recovered", String(Date.now()));
    sessionStorage.setItem(CONTINUE_KEY, "1");
    location.reload();
  }
  render() {
    return this.state.broken ? <p style={{ position: "fixed", inset: 0, display: "grid", placeItems: "center", fontSize: 32 }}>จอเกมสะดุด ปิดแล้วเปิดเกมใหม่ เกมเดิมยังอยู่</p> : this.props.children;
  }
}

createRoot(document.getElementById("root")!).render(
  <Recover>
    <App />
  </Recover>
);
