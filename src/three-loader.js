let cached = null;

async function tryImport(path, timeoutMs = 4500) {
  try {
    return await Promise.race([
      import(path),
      new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), timeoutMs)),
    ]);
  } catch {
    return null;
  }
}

export async function loadThree() {
  if (cached) return cached;

  // Prefer local vendored modules if present (offline-friendly).
  const localThree = await tryImport("../vendor/three.module.js");
  const localControls = await tryImport("../vendor/OrbitControls.js");
  if (localThree?.default || localThree?.Scene) {
    if (!localControls?.OrbitControls) {
      throw new Error("Found local three.module.js but missing vendor/OrbitControls.js");
    }
    cached = { THREE: localThree, OrbitControls: localControls.OrbitControls, source: "local" };
    return cached;
  }

  // CDN fallbacks
  const cdns = [
    {
      three: "https://unpkg.com/three@0.164.1/build/three.module.js",
      controls: "https://unpkg.com/three@0.164.1/examples/jsm/controls/OrbitControls.js",
      source: "unpkg",
    },
    {
      three: "https://cdn.jsdelivr.net/npm/three@0.164.1/build/three.module.js",
      controls: "https://cdn.jsdelivr.net/npm/three@0.164.1/examples/jsm/controls/OrbitControls.js",
      source: "jsdelivr",
    },
  ];

  for (const c of cdns) {
    const three = await tryImport(c.three);
    const controls = await tryImport(c.controls);
    if (three && controls?.OrbitControls) {
      cached = { THREE: three, OrbitControls: controls.OrbitControls, source: c.source };
      return cached;
    }
  }

  throw new Error("Failed to load Three.js. Check your network or vendor Three.js locally.");
}
