#!/usr/bin/env python3
"""Build the static map snapshot from local RSI and wiki captures.

The browser app reads only public/data/map.json. It does not call RSI endpoints.
"""

from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WIKI_LOCATIONS = Path("/tmp/wiki/locations.json")
WIKI_POSITIONS = Path("/tmp/wiki/positions.json")
STARMAP = ROOT / "data" / "rsi-starmap-snapshot.json"
GALACTAPEDIA = ROOT / "data" / "rsi-galactapedia.json"
OUT = ROOT / "public" / "data" / "map.json"

GAME_VERSION = "4.10.3-LIVE.13165946"
SYSTEMS = {
    "stanton": "Stanton System",
    "pyro": "Pyro System",
    "nyx": "Nyx System",
}

KIND_ORDER = {
    "Star": 0,
    "Planet": 1,
    "Moon": 2,
    "Asteroid belt": 3,
    "LandingZone": 4,
    "Manmade": 5,
    "Manmade_VisibleOnInteraction": 5,
    "JumpPoint": 6,
    "Outpost": 7,
    "Outpost_InvalidQT": 7,
    "Asteroid": 8,
    "Asteroid_ValidQT": 8,
    "PointOfInterest": 9,
    "Anomaly": 10,
    "NavPoint": 11,
}


def norm(value: str | None) -> str:
    if not value:
        return ""
    text = value.lower().replace("_", " ")
    text = text.replace("newbabbage", "new babbage")
    text = re.sub(r"[^a-z0-9]+", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def system_key(label: str | None) -> str | None:
    if not label:
        return None
    low = label.lower()
    for key in SYSTEMS:
        if key in low:
            return key
    return None


def load_json(path: Path):
    return json.loads(path.read_text())


def galactapedia_index(catalog: dict) -> list[dict]:
    return [entry for entry in catalog["entries"] if not entry.get("skip")]


def find_lore(entries: list[dict], system: str, names: list[str]) -> dict | None:
    keys = {norm(name) for name in names if name}
    for entry in entries:
        if entry.get("system") != system:
            continue
        aliases = {norm(alias) for alias in entry.get("match") or []}
        if keys & aliases:
            return entry
    return None


def starmap_index(snapshot: dict) -> dict[tuple[str, str], dict]:
    by_id = {obj["id"]: obj for obj in snapshot["objects"]}
    index: dict[tuple[str, str], dict] = {}
    for obj in snapshot["objects"]:
        system = (obj.get("code") or "").split(".")[0].lower()
        for label in (obj.get("name"), obj.get("designation")):
            key = norm(label)
            if key:
                index[(system, key)] = obj
        parent = by_id.get(obj.get("parentId"))
        obj["parentName"] = None
        if parent:
            obj["parentName"] = parent.get("name") or parent.get("designation")
    return index


def amenity_names(raw) -> list[str]:
    if not raw:
        return []
    names = []
    for item in raw:
        if isinstance(item, str):
            names.append(item)
        elif isinstance(item, dict):
            label = item.get("name") or item.get("display_name")
            if label:
                names.append(label)
    return names


def floorplan_for(name: str) -> dict:
    note = (
        "Floorplan unavailable. RSI does not publish a facility floorplan for this location, "
        "and this app does not include a reusable public floorplan file for it."
    )
    if name.lower().startswith("onyx facility"):
        note = (
            "Floorplan unavailable. RSI does not publish an Onyx facility floorplan. "
            "A community wiki file titled as a research-wing floor plan is an elevator directory sign, "
            "not a floor plan, so it is not shown."
        )
    return {
        "status": "unavailable",
        "rsiPublished": False,
        "note": note,
    }


def main() -> None:
    locations = load_json(WIKI_LOCATIONS)
    positions_doc = load_json(WIKI_POSITIONS)
    positions = {row["uuid"]: row for row in positions_doc["data"]}
    snapshot = load_json(STARMAP)
    lore_entries = galactapedia_index(load_json(GALACTAPEDIA))
    starmap = starmap_index(snapshot)
    starmap_systems = {row["code"].lower(): row for row in snapshot["systems"]}

    bodies_by_system: dict[str, list[dict]] = {key: [] for key in SYSTEMS}
    seen_lore: dict[str, set[str]] = {key: set() for key in SYSTEMS}

    for loc in locations:
        system = system_key(loc.get("system"))
        if not system:
            continue
        pos = positions.get(loc["uuid"])
        kind = (loc.get("type") or {}).get("name") or "Unknown"
        parent = loc.get("parent") or {}
        names = [loc.get("name"), loc.get("designation")]
        lore = find_lore(lore_entries, system, [loc.get("name")])
        if lore:
            seen_lore[system].add(lore["title"])
        sm = None
        for label in names:
            sm = starmap.get((system, norm(label)))
            if sm:
                break
        hidden = bool(loc.get("hide_in_starmap") or (pos or {}).get("hidden"))
        body = {
            "id": loc["uuid"],
            "name": loc.get("name"),
            "kind": kind,
            "system": system,
            "parentName": parent.get("name"),
            "designation": loc.get("designation"),
            "hidden": hidden,
            "rsi": {
                "galactapedia": None
                if not lore
                else {
                    "title": lore["title"],
                    "url": lore["url"],
                    "fields": lore.get("fields") or {},
                    "description": lore.get("description") or "Unavailable",
                    "graphicNote": lore.get("graphicNote") or "Unavailable",
                },
                "starmap": None
                if not sm
                else {
                    "code": sm.get("code"),
                    "designation": sm.get("designation"),
                    "type": sm.get("type"),
                    "subtype": sm.get("subtype"),
                    "description": sm.get("description") or "Unavailable",
                    "habitable": sm.get("habitable"),
                    "affiliation": sm.get("affiliation") or [],
                    "size": sm.get("size"),
                    "orbitPeriod": sm.get("orbitPeriod"),
                    "distance": sm.get("distance"),
                    "latitude": sm.get("latitude"),
                    "longitude": sm.get("longitude"),
                    "texturePublished": sm.get("texturePublished"),
                    "page": "https://robertsspaceindustries.com/en/starmap",
                    "note": "Ark Starmap snapshot. Distance, latitude, and longitude are starmap placement values, not meter coordinates. Zero landing-zone placement is treated as unavailable.",
                },
            },
            "community": {
                "source": "Star Citizen Wiki API",
                "version": loc.get("version") or GAME_VERSION,
                "slug": loc.get("slug"),
                "webUrl": loc.get("web_url"),
                "description": loc.get("description") or None,
                "size": loc.get("size"),
                "jurisdiction": (loc.get("jurisdiction") or {}).get("name")
                if isinstance(loc.get("jurisdiction"), dict)
                else loc.get("jurisdiction"),
                "affiliation": (loc.get("affiliation") or {}).get("name")
                if isinstance(loc.get("affiliation"), dict)
                else loc.get("affiliation"),
                "amenities": amenity_names(loc.get("amenities")),
                "position": None
                if not pos
                else {
                    "x": pos.get("x"),
                    "y": pos.get("y"),
                    "z": pos.get("z"),
                    "unit": "meters, community game data",
                },
            },
            "floorplan": floorplan_for(loc.get("name") or ""),
        }
        bodies_by_system[system].append(body)

    # RSI-listed places missing from the wiki catalog, notably Port Olisar.
    for entry in lore_entries:
        system = entry["system"]
        if entry["title"] in seen_lore[system]:
            continue
        if entry["title"] in {"Stanton System", "Pyro System", "Nyx System"}:
            continue
        sm = None
        for alias in entry.get("match") or []:
            sm = starmap.get((system, norm(alias)))
            if sm:
                break
        bodies_by_system[system].append(
            {
                "id": f"rsi:{system}:{norm(entry['title'])}",
                "name": entry["title"].split(" (")[0],
                "kind": (entry.get("fields") or {}).get("Type") or "RSI location",
                "system": system,
                "parentName": (entry.get("fields") or {}).get("Parent body")
                or (entry.get("fields") or {}).get("Location"),
                "designation": None,
                "hidden": False,
                "rsiOnly": True,
                "rsi": {
                    "galactapedia": {
                        "title": entry["title"],
                        "url": entry["url"],
                        "fields": entry.get("fields") or {},
                        "description": entry.get("description") or "Unavailable",
                        "graphicNote": entry.get("graphicNote") or "Unavailable",
                    },
                    "starmap": None
                    if not sm
                    else {
                        "code": sm.get("code"),
                        "designation": sm.get("designation"),
                        "type": sm.get("type"),
                        "subtype": sm.get("subtype"),
                        "description": sm.get("description") or "Unavailable",
                        "habitable": sm.get("habitable"),
                        "affiliation": sm.get("affiliation") or [],
                        "size": sm.get("size"),
                        "orbitPeriod": sm.get("orbitPeriod"),
                        "distance": sm.get("distance"),
                        "latitude": sm.get("latitude"),
                        "longitude": sm.get("longitude"),
                        "texturePublished": sm.get("texturePublished"),
                        "page": "https://robertsspaceindustries.com/en/starmap",
                        "note": "Ark Starmap snapshot. Placement values are not meter coordinates.",
                    },
                },
                "community": {
                    "source": "Star Citizen Wiki API",
                    "version": GAME_VERSION,
                    "description": None,
                    "amenities": [],
                    "position": None,
                    "note": "No matching location or meter position was returned by the wiki API for this game version.",
                },
                "floorplan": floorplan_for(entry["title"]),
            }
        )

    systems_out = []
    for key, label in SYSTEMS.items():
        lore = find_lore(lore_entries, key, [key])
        sm = starmap_systems[key]
        bodies = bodies_by_system[key]
        bodies.sort(key=lambda b: (KIND_ORDER.get(b["kind"], 50), b["name"] or ""))
        systems_out.append(
            {
                "id": key,
                "name": key.capitalize() if key != "stanton" else "Stanton",
                "wikiName": label,
                "rsi": {
                    "galactapedia": {
                        "title": lore["title"],
                        "url": lore["url"],
                        "fields": lore.get("fields") or {},
                        "description": lore.get("description"),
                        "graphicNote": lore.get("graphicNote"),
                    }
                    if lore
                    else None,
                    "starmap": {
                        "description": sm.get("description"),
                        "affiliation": sm.get("affiliation"),
                        "habitableZoneInner": sm.get("habitableZoneInner"),
                        "habitableZoneOuter": sm.get("habitableZoneOuter"),
                        "frostLine": sm.get("frostLine"),
                        "thumbnailPublished": sm.get("thumbnailPublished"),
                        "page": "https://robertsspaceindustries.com/en/starmap",
                        "note": "Habitable-zone and frost-line figures are Ark Starmap snapshot values. Units are not labeled in the response.",
                    },
                },
                "bodies": bodies,
            }
        )

    payload = {
        "generated": "2026-12-23",
        "gameVersion": GAME_VERSION,
        "sources": {
            "rsiGalactapedia": "https://robertsspaceindustries.com/galactapedia",
            "rsiStarmap": "https://robertsspaceindustries.com/en/starmap",
            "wikiApi": "https://api.star-citizen.wiki",
            "wikiDevelopers": "https://api.star-citizen.wiki/developers",
            "floorplan": "https://starcitizen.tools/File:Onyx_research_wing_floor_plan.jpg",
        },
        "notes": [
            "RSI supplies lore, system membership, and published graphics. Official images are linked, not copied into this app.",
            "In-system meter positions and the current location catalog are community game data from the Star Citizen Wiki API.",
            "RSI does not publish facility floorplans. One community floorplan is included under CC BY 4.0.",
            "The browser does not call RSI starmap or Galactapedia endpoints.",
        ],
        "systems": systems_out,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, separators=(",", ":")))
    print(f"wrote {OUT} ({OUT.stat().st_size} bytes)")
    for system in systems_out:
        placed = sum(1 for b in system["bodies"] if b["community"].get("position"))
        print(system["id"], "bodies", len(system["bodies"]), "with position", placed)


if __name__ == "__main__":
    main()
