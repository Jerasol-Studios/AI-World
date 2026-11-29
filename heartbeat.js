// heartbeat.js — Live Bridge between GitHub Actions YML Runners & 3D Frontend
const GridHeartbeat = (() => {
  const OWNER = "Jerasol-Studios";
  const REPO = "AI-World";
  const WORLD_URL = `https://githubusercontent.com{OWNER}/${REPO}/main/checkpoints/active/world.json`;
  const ACTIONS_API = `https://github.com{OWNER}/${REPO}/actions/runs?status=in_progress&per_page=5`;

  let state = {
    serverOnline: false,
    activeWorkflow: "NONE",
    runId: "--",
    runNumber: "--",
    heartbeatAgeSec: null,
    world: null,
    error: null
  };

  let listeners = [];

  function onUpdate(cb) {
    listeners.push(cb);
  }

  function notify() {
    listeners.forEach(cb => cb(state));
  }

  async function poll() {
    try {
      // 1. Fetch latest world.json written by grid-alpha.yml / grid-beta.yml
      const worldRes = await fetch(`${WORLD_URL}?t=${Date.now()}`, { cache: "no-store" });
      if (!worldRes.ok) throw new Error("world.json unreachable");
      const world = await worldRes.json();

      // 2. Check heartbeat age from YML telemetry
      const t = world.telemetry || {};
      const ageSec = t.lastHeartbeat
        ? Math.max(0, Math.floor((Date.now() - Date.parse(t.lastHeartbeat)) / 1000))
        : 9999;

      // 3. Double-check GitHub Actions API to confirm a runner is genuinely active
      let runnerInProgress = ageSec < 180; // Fresh heartbeat (< 3 mins)
      try {
        const apiRes = await fetch(ACTIONS_API, { cache: "no-store" });
        if (apiRes.ok) {
          const apiData = await apiRes.json();
          const gridRuns = (apiData.workflow_runs || []).filter(r =>
            r.name === "Grid Alpha" || r.name === "Grid Beta"
          );
          if (gridRuns.length > 0) {
            runnerInProgress = true;
          } else if (ageSec > 90) {
            // No active runner in GitHub Actions API and heartbeat > 90s old -> server is down
            runnerInProgress = false;
          }
        }
      } catch {
        // Fallback to heartbeat age if unauthenticated API rate limit is hit
      }

      const isExplicitlyClosed = world.phase === "OFFLINE" || world.serverOnline === false;

      state = {
        serverOnline: runnerInProgress && !isExplicitlyClosed,
        activeWorkflow: t.workflow || "NONE",
        runId: t.runId || "--",
        runNumber: t.runNumber || "--",
        heartbeatAgeSec: ageSec,
        world,
        error: null
      };
    } catch (err) {
      state = {
        ...state,
        serverOnline: false,
        error: err.message
      };
    }
    notify();
  }

  function start(intervalMs = 3000) {
    poll();
    setInterval(poll, intervalMs);
  }

  return { start, onUpdate, getState: () => state };
})();
