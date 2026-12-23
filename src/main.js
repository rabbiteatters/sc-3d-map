import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { CSS2DObject, CSS2DRenderer } from "three/addons/renderers/CSS2DRenderer.js";

const MAJOR = new Set(["Star", "Planet", "Moon", "LandingZone", "Manmade", "Manmade_VisibleOnInteraction", "Space station", "UEE city", "Sealed settlement", "Asteroid belt", "Asteroid"]);
const LOCATION_KINDS = new Set(["LandingZone", "Manmade", "Manmade_VisibleOnInteraction", "Space station", "UEE city", "Sealed settlement"]);
const OUTPOST_KINDS = new Set(["Outpost", "Outpost_InvalidQT"]);
const MINOR_KINDS = new Set(["Asteroid", "Asteroid_ValidQT", "PointOfInterest", "Anomaly", "NavPoint", "JumpPoint"]);
const STATION_ICON_KINDS = new Set(["Space station", "Manmade_VisibleOnInteraction"]);
const BASE_ICON_KINDS = new Set(["Outpost", "Outpost_InvalidQT"]);
const CITY_ICON_KINDS = new Set(["LandingZone", "UEE city", "Sealed settlement"]);

const canvas = document.querySelector("#map");
const listEl = document.querySelector("#list");
const detailsEl = document.querySelector("#details");
const noteEl = document.querySelector("#stage-note");
const searchEl = document.querySelector("#search");
const showLocations = document.querySelector("#show-locations");
const showOutposts = document.querySelector("#show-outposts");
const showHidden = document.querySelector("#show-hidden");
const showMinor = document.querySelector("#show-minor");

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
const labelRenderer = new CSS2DRenderer();
labelRenderer.domElement.className = "label-layer";
document.querySelector(".stage").appendChild(labelRenderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color("#04060a");
const camera = new THREE.PerspectiveCamera(50, 1, 0.01, 5000);
camera.position.set(0, 28, 64);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;

scene.add(new THREE.AmbientLight(0xffffff, 0.55));
const sunLight = new THREE.PointLight(0xfff2cc, 2.2, 0, 1.4);
scene.add(sunLight);

const starfield = new THREE.Points(
  new THREE.BufferGeometry(),
  new THREE.PointsMaterial({ color: 0x8899aa, size: 0.35 })
);
scene.add(starfield);

const markerRoot = new THREE.Group();
scene.add(markerRoot);
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();

let catalog = null;
let systemId = "stanton";
let selectedId = null;
let focusId = null;
let markers = [];
let labels = [];
let orbits = [];

const KIND_LABELS = {
  LandingZone: "Landing zone",
  Manmade: "Manmade",
  Manmade_VisibleOnInteraction: "Station",
  Outpost_InvalidQT: "Outpost",
  Asteroid_ValidQT: "Quantum-valid asteroid",
  PointOfInterest: "Point of interest",
  JumpPoint: "Jump point",
  NavPoint: "Nav point",
};

function iconKind(kind) {
  if (kind === "PointOfInterest") return "poi";
  if (STATION_ICON_KINDS.has(kind)) return "station";
  if (BASE_ICON_KINDS.has(kind)) return "base";
  if (CITY_ICON_KINDS.has(kind)) return "city";
  if (kind === "Asteroid_ValidQT") return "qt";
  return null;
}

function iconMarkup(kind) {
  const key = iconKind(kind);
  if (!key) return "";
  return `<span class="marker-icon marker-${key}" aria-hidden="true"></span>`;
}

function kindLabel(kind) {
  return KIND_LABELS[kind] || kind;
}

function unavailable(value) {
  if (value === null || value === undefined || value === "") return "Unavailable";
  if (Array.isArray(value) && value.length === 0) return "Unavailable";
  return String(value);
}

function currentSystem() {
  return catalog.systems.find((system) => system.id === systemId);
}

function visibleBodies() {
  const query = searchEl.value.trim().toLowerCase();
  return currentSystem().bodies.filter((body) => {
    if (query && !(body.name || "").toLowerCase().includes(query) && !(body.parentName || "").toLowerCase().includes(query)) {
      return false;
    }
    if (body.hidden && !showHidden.checked) return false;
    if (MAJOR.has(body.kind) || body.kind === "Star" || body.kind === "Planet" || body.kind === "Moon") {
      if (LOCATION_KINDS.has(body.kind) && !showLocations.checked) return false;
      if ((body.kind === "Asteroid" || body.kind === "Asteroid belt") && body.name !== "Delamar" && body.name !== "Glaciem Ring" && body.name !== "Keeger Belt" && body.name !== "Aaron Halo" && body.name !== "Akiro Cluster") {
        return showMinor.checked;
      }
      return true;
    }
    if (OUTPOST_KINDS.has(body.kind)) return showOutposts.checked;
    if (MINOR_KINDS.has(body.kind)) return showMinor.checked;
    return showLocations.checked;
  });
}

function starPosition(system) {
  const star = system.bodies.find((body) => body.kind === "Star" && body.community?.position);
  return star?.community.position || { x: 0, y: 0, z: 0 };
}

function displayScale(origin, bodies) {
  let max = 1;
  for (const body of bodies) {
    const pos = body.community?.position;
    if (!pos) continue;
    const dx = pos.x - origin.x;
    const dy = pos.y - origin.y;
    const dz = pos.z - origin.z;
    max = Math.max(max, Math.hypot(dx, dy, dz));
  }
  return 42 / max;
}

function markerColor(kind) {
  if (kind === "Star") return 0xffd27a;
  if (kind === "Planet") return 0x7ea0c4;
  if (kind === "Moon") return 0xb7c0c8;
  if (LOCATION_KINDS.has(kind)) return 0xd7b56d;
  if (OUTPOST_KINDS.has(kind)) return 0x9dcea8;
  return 0x6d7c8f;
}

function markerRadius(kind) {
  if (kind === "Star") return 1.8;
  if (kind === "Planet") return 1.15;
  if (kind === "Moon") return 0.7;
  if (LOCATION_KINDS.has(kind)) return 0.42;
  return 0.24;
}

function clearMarkers() {
  for (const marker of markers) {
    marker.geometry?.dispose();
    marker.material?.dispose();
    markerRoot.remove(marker);
  }
  for (const orbit of orbits) {
    orbit.geometry.dispose();
    orbit.material.dispose();
    markerRoot.remove(orbit);
  }
  for (const label of labels) markerRoot.remove(label);
  markers = [];
  orbits = [];
  labels = [];
}

function displayPoint(pos, origin, scale) {
  return new THREE.Vector3((pos.x - origin.x) * scale, (pos.z - origin.z) * scale, (pos.y - origin.y) * scale);
}

function parentBody(system, body) {
  if (!body.parentName) return null;
  return system.bodies.find((item) => item.name === body.parentName && item.community?.position) || null;
}

function orbitCircle(system, body, origin, scale, viewRadius) {
  if (body.kind !== "Planet" && body.kind !== "Moon") return null;
  const pos = body.community?.position;
  const parent = parentBody(system, body);
  if (!pos || !parent) return null;

  const center = displayPoint(parent.community.position, origin, scale);
  const point = displayPoint(pos, origin, scale);
  const radial = point.clone().sub(center);
  const radius = radial.length();
  if (radius < 1e-6) return null;
  if (viewRadius && radius > viewRadius * 1.2) return null;

  const up = new THREE.Vector3(0, 1, 0);
  let normal = up.clone();
  if (Math.abs(radial.clone().normalize().dot(up)) > 0.98) normal = new THREE.Vector3(1, 0, 0);
  const axisU = radial.clone().normalize();
  const axisV = new THREE.Vector3().crossVectors(normal, axisU).normalize();
  const planeNormal = new THREE.Vector3().crossVectors(axisU, axisV).normalize();
  axisV.crossVectors(planeNormal, axisU).normalize();

  const segments = 128;
  const points = [];
  for (let i = 0; i <= segments; i += 1) {
    const angle = (i / segments) * Math.PI * 2;
    points.push(
      center
        .clone()
        .addScaledVector(axisU, Math.cos(angle) * radius)
        .addScaledVector(axisV, Math.sin(angle) * radius)
    );
  }

  const line = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(points),
    new THREE.LineBasicMaterial({
      color: body.kind === "Moon" ? 0x8ea0b5 : 0x6f87a3,
      transparent: true,
      opacity: body.kind === "Moon" ? 0.85 : 0.7,
    })
  );
  line.userData.bodyId = body.id;
  return line;
}

function focusBody(system) {
  if (!focusId) return null;
  return system.bodies.find((body) => body.id === focusId && body.community?.position) || null;
}

function viewBodies(system, bodies) {
  const focus = focusBody(system);
  if (!focus) return bodies;
  return bodies.filter((body) => body.id === focus.id || body.parentName === focus.name);
}

function renderSystem() {
  const system = currentSystem();
  const bodies = visibleBodies();
  const shown = viewBodies(system, bodies);
  const focus = focusBody(system);
  const origin = focus?.community.position || starPosition(system);
  const scaleBodies = shown.filter((body) => body.community?.position && (focus || body.kind === "Star" || body.kind === "Planet" || body.kind === "Moon" || LOCATION_KINDS.has(body.kind)));
  const scale = displayScale(origin, scaleBodies.length ? scaleBodies : shown);
  clearMarkers();

  let viewRadius = 0;
  for (const body of shown) {
    const pos = body.community?.position;
    if (!pos) continue;
    viewRadius = Math.max(viewRadius, displayPoint(pos, origin, scale).length());
  }

  for (const body of shown) {
    const orbit = orbitCircle(system, body, origin, scale, viewRadius);
    if (!orbit) continue;
    markerRoot.add(orbit);
    orbits.push(orbit);
  }

  for (const body of shown) {
    const pos = body.community?.position;
    if (!pos) continue;
    const icon = iconKind(body.kind);
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(icon ? 0.55 : markerRadius(body.kind), 20, 16),
      icon
        ? new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
        : new THREE.MeshStandardMaterial({
            color: markerColor(body.kind),
            emissive: body.kind === "Star" ? 0x6a4a12 : 0x000000,
            roughness: 0.7,
          })
    );
    mesh.position.set((pos.x - origin.x) * scale, (pos.z - origin.z) * scale, (pos.y - origin.y) * scale);
    mesh.userData.bodyId = body.id;
    markerRoot.add(mesh);
    markers.push(mesh);

    if (icon) {
      const badge = document.createElement("div");
      badge.className = `map-marker marker-icon marker-${icon}`;
      badge.title = body.name || "";
      const tag = new CSS2DObject(badge);
      tag.position.copy(mesh.position);
      markerRoot.add(tag);
      labels.push(tag);
    }

    if (body.kind === "Star" || body.kind === "Planet" || body.kind === "Moon" || body.id === selectedId) {
      const label = document.createElement("div");
      label.className = "body-label";
      label.textContent = body.name;
      const tag = new CSS2DObject(label);
      tag.position.copy(mesh.position);
      tag.position.y += (icon ? 1.1 : markerRadius(body.kind)) + 0.35;
      markerRoot.add(tag);
      labels.push(tag);
    }
  }

  const star = markers.find((marker) => {
    const body = system.bodies.find((item) => item.id === marker.userData.bodyId);
    return body?.kind === "Star";
  });
  if (star) sunLight.position.copy(star.position);

  const focusNote = focus ? ` Focused on ${focus.name} and locations whose community parent is ${focus.name}.` : "";
  noteEl.textContent = `${system.name}: ${bodies.length} listed items.${focusNote} Markers and orbit circles use community meter positions, scaled for display. Each circle is centered on the parent and passes through the body. Station markers are an original bracket frame with a short bar on each side. Planetary bases use an original partial hexagon, and landing zones use an original closed hexagon. Manmade is a mixed community type, so those markers stay as spheres. Bodies without a community position stay in the list and are not placed in the view.`;
  renderList(bodies);
  if (selectedId) {
    const selected = system.bodies.find((body) => body.id === selectedId);
    if (selected) showDetails(selected);
  } else {
    showSystemDetails(system);
  }
}

function renderList(bodies) {
  listEl.innerHTML = "";
  for (const body of bodies) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.id = body.id;
    button.className = body.id === selectedId ? "active" : "";
    button.innerHTML = `<strong>${iconMarkup(body.kind)}${escapeHtml(body.name || "Unnamed")}</strong><small>${escapeHtml(kindLabel(body.kind))}${body.parentName ? " · " + escapeHtml(body.parentName) : ""}${body.community?.position ? "" : " · position unavailable"}</small>`;
    button.addEventListener("click", () => selectBody(body.id, true));
    listEl.appendChild(button);
  }
}

function selectBody(id, fly) {
  selectedId = id;
  const body = currentSystem().bodies.find((item) => item.id === id);
  if (!body) return;
  if (body.kind === "Star") {
    focusId = null;
  } else if (body.kind === "Planet" || body.kind === "Moon") {
    focusId = body.community?.position ? body.id : null;
  } else if (body.parentName) {
    const parent = currentSystem().bodies.find((item) => item.name === body.parentName && item.community?.position);
    focusId = parent ? parent.id : null;
  }
  renderSystem();
  showDetails(body);
  detailsEl.scrollTop = 0;
  if (fly) frameVisibleMarkers();
}

function frameVisibleMarkers() {
  let radius = 4;
  for (const marker of markers) {
    radius = Math.max(radius, marker.position.length());
  }
  const distance = radius * 2.6;
  controls.target.set(0, 0, 0);
  camera.position.set(distance * 0.25, distance * 0.4, distance);
}

function showSystemDetails(system) {
  const lore = system.rsi.galactapedia;
  const starmap = system.rsi.starmap;
  detailsEl.innerHTML = `
    <p class="eyebrow">${escapeHtml(system.name)} system</p>
    <h2>${escapeHtml(system.name)}</h2>
    <span class="tag rsi">RSI lore</span>
    ${lore ? `<p>${escapeHtml(lore.description)}</p><p class="source"><a href="${lore.url}" target="_blank" rel="noreferrer">${escapeHtml(lore.title)}</a></p>` : "<p>Unavailable</p>"}
    <h3>Ark Starmap snapshot</h3>
    <p>${escapeHtml(starmap.description || "Unavailable")}</p>
    <dl>
      <dt>Affiliation</dt><dd>${escapeHtml(unavailable((starmap.affiliation || []).join(", ")))}</dd>
      <dt>Habitable zone</dt><dd>${escapeHtml(unavailable(starmap.habitableZoneInner))} to ${escapeHtml(unavailable(starmap.habitableZoneOuter))}</dd>
      <dt>Frost line</dt><dd>${escapeHtml(unavailable(starmap.frostLine))}</dd>
    </dl>
    <p class="source">${escapeHtml(starmap.note)}</p>
    <p class="source">${escapeHtml(lore?.graphicNote || "Official graphic: Unavailable")}</p>
  `;
}

function fieldList(fields) {
  const entries = Object.entries(fields || {});
  if (!entries.length) return "<p>Unavailable</p>";
  return `<dl>${entries.map(([key, value]) => `<dt>${escapeHtml(key)}</dt><dd>${escapeHtml(unavailable(value))}</dd>`).join("")}</dl>`;
}

function showDetails(body) {
  const lore = body.rsi?.galactapedia;
  const starmap = body.rsi?.starmap;
  const community = body.community || {};
  const pos = community.position;
  const floor = body.floorplan || {};
  detailsEl.innerHTML = `
    <p class="eyebrow">${iconMarkup(body.kind)}${escapeHtml(kindLabel(body.kind))}</p>
    <h2>${escapeHtml(body.name || "Unnamed")}</h2>
    <p class="muted">${escapeHtml(body.parentName ? "Parent: " + body.parentName : "Parent unavailable")}</p>
    <h3>RSI planetary or location info</h3>
    <span class="tag rsi">RSI</span>
    ${
      lore
        ? `<p>${escapeHtml(lore.description || "Unavailable")}</p>${fieldList(lore.fields)}<p class="source"><a href="${lore.url}" target="_blank" rel="noreferrer">Official Galactapedia article</a></p><p class="source">${escapeHtml(lore.graphicNote || "Official graphic unavailable")}</p>`
        : `<p>RSI Galactapedia text for this location is unavailable in this map's source set.</p>`
    }
    <h3>Ark Starmap snapshot</h3>
    ${
      starmap
        ? `<p>${escapeHtml(starmap.description || "Unavailable")}</p>
           <dl>
             <dt>Designation</dt><dd>${escapeHtml(unavailable(starmap.designation))}</dd>
             <dt>Subtype</dt><dd>${escapeHtml(unavailable(starmap.subtype))}</dd>
             <dt>Size</dt><dd>${escapeHtml(unavailable(starmap.size))}</dd>
             <dt>Orbit period</dt><dd>${escapeHtml(unavailable(starmap.orbitPeriod))}</dd>
             <dt>Habitable</dt><dd>${escapeHtml(starmap.habitable === null || starmap.habitable === undefined ? "Unavailable" : starmap.habitable ? "Yes" : "No")}</dd>
           </dl>
           <p class="source"><a href="${starmap.page}" target="_blank" rel="noreferrer">Ark Starmap</a>. ${escapeHtml(starmap.note)}</p>
           <p class="source">Published starmap texture: ${starmap.texturePublished ? "yes, linked from the official map and not copied here" : "unavailable"}</p>`
        : `<p>Ark Starmap record unavailable for this location.</p>`
    }
    <h3>Community game data</h3>
    <span class="tag community">Not RSI</span>
    <p>${escapeHtml(community.description || "Community description unavailable.")}</p>
    <dl>
      <dt>Game version</dt><dd>${escapeHtml(unavailable(community.version || catalog.gameVersion))}</dd>
      <dt>Position</dt><dd>${pos ? `${pos.x}, ${pos.y}, ${pos.z} m` : "Unavailable"}</dd>
      <dt>Size</dt><dd>${escapeHtml(unavailable(community.size))}</dd>
      <dt>Jurisdiction</dt><dd>${escapeHtml(unavailable(community.jurisdiction))}</dd>
      <dt>Amenities</dt><dd>${escapeHtml(unavailable(community.amenities))}</dd>
    </dl>
    <p class="source">Positions, amenities, and this description come from the Star Citizen Wiki API. They are community game data, not an RSI publication.${community.webUrl ? ` <a href="${community.webUrl}" target="_blank" rel="noreferrer">Wiki API record</a>` : ""}</p>
    ${community.note ? `<p class="source">${escapeHtml(community.note)}</p>` : ""}
    <h3>Facility floorplan</h3>
    ${
      floor.status === "available"
        ? `<div class="floorplan">
             <p>${escapeHtml(floor.caption)}</p>
             <img src="${floor.image}" alt="${escapeHtml(floor.title)}" />
             <p class="source">Floor plan by ${escapeHtml(floor.author)}, <a href="${floor.licenseUrl}" target="_blank" rel="noreferrer">${escapeHtml(floor.license)}</a>. Source: <a href="${floor.sourceUrl}" target="_blank" rel="noreferrer">Star Citizen Wiki file page</a>.</p>
             <p class="source">${escapeHtml(floor.note)}</p>
           </div>`
        : `<p>${escapeHtml(floor.note || "Floorplan unavailable.")}</p>`
    }
  `;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function resize() {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  renderer.setSize(width, height, false);
  labelRenderer.setSize(width, height);
  camera.aspect = width / Math.max(height, 1);
  camera.updateProjectionMatrix();
}

function animate() {
  controls.update();
  renderer.render(scene, camera);
  labelRenderer.render(scene, camera);
  requestAnimationFrame(animate);
}

canvas.addEventListener("pointerdown", (event) => {
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hit = raycaster.intersectObjects(markers)[0];
  if (hit) selectBody(hit.object.userData.bodyId, false);
});

for (const button of document.querySelectorAll("[data-system]")) {
  button.addEventListener("click", () => {
    systemId = button.dataset.system;
    selectedId = null;
    focusId = null;
    for (const other of document.querySelectorAll("[data-system]")) {
      other.classList.toggle("active", other === button);
    }
    camera.position.set(0, 28, 64);
    controls.target.set(0, 0, 0);
    renderSystem();
  });
}

const layoutEl = document.querySelector(".layout");
const sidebarToggle = document.querySelector("#sidebar-toggle");

function setSidebarHidden(hidden) {
  layoutEl.classList.toggle("sidebar-hidden", hidden);
  sidebarToggle.setAttribute("aria-expanded", hidden ? "false" : "true");
  sidebarToggle.textContent = hidden ? "Show locations" : "Hide locations";
  requestAnimationFrame(() => resize());
}

sidebarToggle.addEventListener("click", () => {
  setSidebarHidden(!layoutEl.classList.contains("sidebar-hidden"));
});

document.querySelector("#system-view").addEventListener("click", () => {
  focusId = null;
  selectedId = null;
  camera.position.set(0, 28, 64);
  controls.target.set(0, 0, 0);
  renderSystem();
  detailsEl.scrollTop = 0;
});

for (const input of [searchEl, showLocations, showOutposts, showHidden, showMinor]) {
  input.addEventListener("input", () => renderSystem());
}

window.addEventListener("resize", resize);

const stars = [];
for (let i = 0; i < 700; i += 1) {
  stars.push((Math.random() - 0.5) * 400, (Math.random() - 0.5) * 400, (Math.random() - 0.5) * 400);
}
starfield.geometry.setAttribute("position", new THREE.Float32BufferAttribute(stars, 3));

async function boot() {
  const response = await fetch(`${import.meta.env.BASE_URL}data/map.json`);
  catalog = await response.json();
  resize();
  renderSystem();
  animate();
}

boot().catch((error) => {
  noteEl.textContent = "Map data failed to load.";
  console.error(error);
});
