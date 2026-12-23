// Administrative-district overlay for the combined delivery territory.
// GeoJSON rings are [lon, lat]. Naver LatLng is (lat, lon).

export const DISTRICT_ORDER = [
  "매탄1동",
  "매탄2동",
  "매탄3동",
  "매탄4동",
  "원천동",
  "영통1동",
  "영통2동",
  "영통3동",
  "광교1동",
  "우만2동",
  "인계동",
];

export const DISTRICT_STYLE = {
  매탄1동: { fill: "#F4A6A6", stroke: "#C62828", label: "매탄1동" },
  매탄2동: { fill: "#F0C48A", stroke: "#E65100", label: "매탄2동" },
  매탄3동: { fill: "#D5D48A", stroke: "#827717", label: "매탄3동" },
  매탄4동: { fill: "#A8D5A2", stroke: "#2E7D32", label: "매탄4동" },
  원천동: { fill: "#8FCBE0", stroke: "#0277BD", label: "원천동" },
  영통1동: { fill: "#8AA4E0", stroke: "#283593", label: "영통1동" },
  영통2동: { fill: "#B39DDB", stroke: "#4527A0", label: "영통2동" },
  영통3동: { fill: "#E0A0C8", stroke: "#AD1457", label: "영통3동" },
  광교1동: { fill: "#7EC8C3", stroke: "#00695C", label: "광교1동(이의동)" },
  우만2동: { fill: "#C4B09A", stroke: "#5D4037", label: "우만2동" },
  인계동: { fill: "#B0B0B0", stroke: "#424242", label: "인계동" },
};

export function shortDongName(admNm) {
  const text = String(admNm || "").trim();
  if (!text) return "";
  const parts = text.split(/\s+/);
  return parts[parts.length - 1];
}

export function lonLatToLatLng(coord) {
  return { lat: Number(coord[1]), lon: Number(coord[0]) };
}

export function ringsFromGeometry(geometry) {
  if (!geometry || !geometry.coordinates) return [];
  if (geometry.type === "Polygon") {
    return geometry.coordinates.map((ring) => ring.map(lonLatToLatLng));
  }
  if (geometry.type === "MultiPolygon") {
    return geometry.coordinates.flatMap((poly) => poly.map((ring) => ring.map(lonLatToLatLng)));
  }
  return [];
}

export function openRing(ring) {
  if (!ring || ring.length < 2) return ring || [];
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first.lat === last.lat && first.lon === last.lon) return ring.slice(0, -1);
  return ring.slice();
}

export function pointInRing(lat, lon, ring) {
  const pts = openRing(ring);
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const yi = pts[i].lat;
    const yj = pts[j].lat;
    const xi = pts[i].lon;
    const xj = pts[j].lon;
    const intersect = yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi + 0.0) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function ringCentroid(ring) {
  const pts = openRing(ring);
  if (!pts.length) return null;
  let lat = 0;
  let lon = 0;
  for (const p of pts) {
    lat += p.lat;
    lon += p.lon;
  }
  return { lat: lat / pts.length, lon: lon / pts.length };
}

export function labelPoint(ring) {
  const pts = openRing(ring);
  if (pts.length < 3) return ringCentroid(ring);
  const centroid = ringCentroid(pts);
  if (centroid && pointInRing(centroid.lat, centroid.lon, pts)) return centroid;

  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;
  for (const p of pts) {
    minLat = Math.min(minLat, p.lat);
    maxLat = Math.max(maxLat, p.lat);
    minLon = Math.min(minLon, p.lon);
    maxLon = Math.max(maxLon, p.lon);
  }
  const mid = { lat: (minLat + maxLat) / 2, lon: (minLon + maxLon) / 2 };
  if (pointInRing(mid.lat, mid.lon, pts)) return mid;

  for (let i = 1; i <= 8; i += 1) {
    for (let j = 1; j <= 8; j += 1) {
      const lat = minLat + ((maxLat - minLat) * i) / 9;
      const lon = minLon + ((maxLon - minLon) * j) / 9;
      if (pointInRing(lat, lon, pts)) return { lat, lon };
    }
  }
  return pts[0];
}

export function collectBounds(districts) {
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;
  for (const district of districts) {
    for (const ring of district.rings) {
      for (const p of ring) {
        minLat = Math.min(minLat, p.lat);
        maxLat = Math.max(maxLat, p.lat);
        minLon = Math.min(minLon, p.lon);
        maxLon = Math.max(maxLon, p.lon);
      }
    }
  }
  if (!Number.isFinite(minLat)) return null;
  return { minLat, maxLat, minLon, maxLon };
}

export function districtsFromGeoJSON(geojson) {
  const features = (geojson && geojson.features) || [];
  const byName = new Map();
  for (const feature of features) {
    const name = shortDongName(feature && feature.properties && feature.properties.adm_nm);
    if (!DISTRICT_STYLE[name]) continue;
    const rings = ringsFromGeometry(feature.geometry).filter((ring) => openRing(ring).length >= 3);
    if (!rings.length) continue;
    byName.set(name, {
      name,
      label: DISTRICT_STYLE[name].label,
      fill: DISTRICT_STYLE[name].fill,
      stroke: DISTRICT_STYLE[name].stroke,
      rings,
      labelAt: labelPoint(rings[0]),
    });
  }
  return DISTRICT_ORDER.map((name) => byName.get(name)).filter(Boolean);
}

function showNote(text) {
  const note = document.getElementById("note");
  if (!note) return;
  note.hidden = false;
  note.textContent = text;
}

function hideNote() {
  const note = document.getElementById("note");
  if (note) note.hidden = true;
}

function loadMaps(id) {
  return new Promise((resolve, reject) => {
    if (window.naver && window.naver.maps && window.naver.maps.Map) {
      resolve();
      return;
    }
    window.navermap_authFailure = function () {
      showNote("지도를 불러오지 못했습니다.");
    };
    const script = document.createElement("script");
    script.src = "https://oapi.map.naver.com/openapi/v3/maps.js?ncpKeyId=" + encodeURIComponent(id);
    script.async = true;
    script.onload = function () {
      resolve();
    };
    script.onerror = function () {
      reject(new Error("map"));
    };
    document.head.appendChild(script);
  });
}

function toNaverPath(ring) {
  return openRing(ring).map((p) => new naver.maps.LatLng(p.lat, p.lon));
}

function mapSize(mapEl) {
  const rect = mapEl.getBoundingClientRect();
  return new naver.maps.Size(Math.max(1, Math.round(rect.width)), Math.max(1, Math.round(rect.height)));
}

function resizeMap(map, mapEl) {
  if (!map || !mapEl) return;
  const width = Math.max(1, Math.round(mapEl.clientWidth || window.innerWidth));
  const height = Math.max(1, Math.round(mapEl.clientHeight || window.innerHeight));
  if (typeof map.setSize === "function") {
    map.setSize(new naver.maps.Size(width, height));
  }
  if (typeof map.autoResize === "function") map.autoResize();
}

function syncLabelVisibility(map, labels) {
  if (!map || !labels) return;
  const show = map.getZoom() >= 12;
  for (const marker of labels) marker.setMap(show ? map : null);
}

function fitDistricts(map, bounds) {
  if (!map || !bounds) return;
  const box = new naver.maps.LatLngBounds(
    new naver.maps.LatLng(bounds.minLat, bounds.minLon),
    new naver.maps.LatLng(bounds.maxLat, bounds.maxLon)
  );
  const pad = window.innerWidth < 720 ? 28 : 48;
  try {
    map.fitBounds(box, { top: pad + 36, right: pad + 8, bottom: pad + 28, left: pad });
  } catch (err) {
    map.fitBounds(box);
  }
}

function drawDistricts(map, districts) {
  const shapes = [];
  const labels = [];
  for (const district of districts) {
    for (const ring of district.rings) {
      shapes.push(
        new naver.maps.Polygon({
          map,
          paths: toNaverPath(ring),
          clickable: false,
          fillColor: district.fill,
          fillOpacity: 0.32,
          strokeColor: district.stroke,
          strokeOpacity: 0.92,
          strokeWeight: 2,
          strokeLineCap: "round",
          strokeLineJoin: "round",
          zIndex: 10,
        })
      );
    }
    if (district.labelAt) {
      labels.push(
        new naver.maps.Marker({
          map,
          position: new naver.maps.LatLng(district.labelAt.lat, district.labelAt.lon),
          clickable: false,
          zIndex: 20,
          icon: {
            content: `<div class="dong-label" style="color:${district.stroke}">${district.label}</div>`,
            anchor: new naver.maps.Point(0, 0),
          },
        })
      );
    }
  }
  return { shapes, labels };
}

function fillLegend(districts) {
  const list = document.getElementById("legend-list");
  if (!list) return;
  list.innerHTML = districts
    .map(
      (d) =>
        `<li><span class="swatch" style="background:${d.fill};border-color:${d.stroke}"></span>${d.label}</li>`
    )
    .join("");
}

async function boot() {
  const mapEl = document.getElementById("map");
  const id = String(window.NAVER_CLIENT_ID || "").trim();
  if (!id) {
    showNote("지도를 불러오지 못했습니다.");
    return;
  }

  let geojson;
  try {
    const res = await fetch("data/hjd_11.geojson");
    if (!res.ok) throw new Error("geojson");
    geojson = await res.json();
  } catch (err) {
    showNote("행정동 경계를 불러오지 못했습니다.");
    return;
  }

  const districts = districtsFromGeoJSON(geojson);
  if (districts.length !== 11) {
    showNote("행정동 경계를 불러오지 못했습니다.");
    return;
  }
  fillLegend(districts);

  try {
    await loadMaps(id);
  } catch (err) {
    showNote("지도를 불러오지 못했습니다.");
    return;
  }
  if (!window.naver || !naver.maps || !naver.maps.Map || !naver.maps.Polygon) {
    showNote("지도를 불러오지 못했습니다.");
    return;
  }

  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

  const bounds = collectBounds(districts);
  const options = {
    zoom: 13,
    center: new naver.maps.LatLng(
      bounds ? (bounds.minLat + bounds.maxLat) / 2 : 37.27,
      bounds ? (bounds.minLon + bounds.maxLon) / 2 : 127.05
    ),
    size: mapSize(mapEl),
    scaleControl: false,
    mapDataControl: true,
    mapTypeControl: false,
    logoControl: true,
    logoControlOptions: { position: naver.maps.Position.BOTTOM_LEFT },
    zoomControl: true,
    zoomControlOptions: {
      position: naver.maps.Position.RIGHT_CENTER,
      style: naver.maps.ZoomControlStyle.SMALL,
    },
  };
  const styleApi = naver.maps.NaverStyleMapTypeOptions;
  if (styleApi && typeof styleApi.getNormalMap === "function") {
    try {
      const typeId = (naver.maps.MapTypeId && naver.maps.MapTypeId.NORMAL) || "normal";
      options.mapTypes = new naver.maps.MapTypeRegistry({
        [typeId]: styleApi.getNormalMap({ overlayType: "bg.ol.ts.lko" }),
      });
      options.mapTypeId = typeId;
    } catch (err) {
      // Keep the default base map if the style helper is unavailable.
    }
  }

  const map = new naver.maps.Map(mapEl, options);
  resizeMap(map, mapEl);
  const drawn = drawDistricts(map, districts);
  fitDistricts(map, bounds);
  syncLabelVisibility(map, drawn.labels);
  hideNote();

  const onResize = () => {
    resizeMap(map, mapEl);
  };
  window.addEventListener("resize", onResize);
  window.addEventListener("orientationchange", onResize);
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", onResize);
  }
  if (typeof ResizeObserver === "function") {
    new ResizeObserver(onResize).observe(document.documentElement);
    new ResizeObserver(onResize).observe(mapEl);
  }
  naver.maps.Event.addListener(map, "zoom_changed", () => syncLabelVisibility(map, drawn.labels));

  const legend = document.getElementById("legend");
  const legendBtn = document.getElementById("legend-btn");
  if (legend && legendBtn) {
    const compact = window.innerWidth <= 720;
    legend.dataset.open = compact ? "false" : "true";
    legendBtn.setAttribute("aria-expanded", compact ? "false" : "true");
    legendBtn.addEventListener("click", () => {
      const open = legend.dataset.open !== "true";
      legend.dataset.open = open ? "true" : "false";
      legendBtn.setAttribute("aria-expanded", open ? "true" : "false");
    });
  }
  const fitBtn = document.getElementById("fit-btn");
  if (fitBtn) {
    fitBtn.addEventListener("click", () => fitDistricts(map, bounds));
  }

  window.__dongMap = map;
  window.__dongDistricts = districts;
  window.__dongShapes = drawn.shapes;
  window.__dongFit = () => fitDistricts(map, bounds);
  window.__dongYeongtong2North = function () {
    map.setCenter(new naver.maps.LatLng(37.2506, 127.0532));
    map.setZoom(17);
  };
}

if (typeof document !== "undefined" && document.getElementById("map")) {
  boot();
}
