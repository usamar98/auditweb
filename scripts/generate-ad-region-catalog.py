"""Generate the offline Ad Opportunities region catalog from the public provider lists.

Usage: python scripts/generate-ad-region-catalog.py GOOGLE_ADS_ZIP GOOGLE_CSV BING_CSV YAHOO_CSV
Sources used for the current snapshot:
https://developers.google.com/google-ads/api/data/geotargets (2026-10-06)
https://docs.dataforseo.com/v3/serp/google/locations/ (three CSVs, 2026-11-02)
"""
import csv
import io
import json
import sys
import zipfile
from collections import defaultdict
from pathlib import Path


def build(google_ads, provider_files):
    region_types = {
        "Autonomous Community", "Canton", "Governorate", "Prefecture", "Province",
        "Region", "State", "Territory", "Union Territory",
    }
    # Country-specific names for first-level divisions.
    county_countries = {"AL", "EE", "HR", "HU", "IE", "KE", "LR", "LT", "NO", "RO", "SE"}
    department_countries = {"BJ", "BO", "CG", "GT", "HN", "HT", "NI", "PY", "SV", "UY"}
    with zipfile.ZipFile(google_ads) as archive:
        with archive.open(next(name for name in archive.namelist() if name.endswith(".csv"))) as raw:
            active_ids = {r["Criteria ID"] for r in csv.DictReader(io.TextIOWrapper(raw, encoding="utf-8-sig"))
                          if r["Status"] == "Active"}
    records = defaultdict(dict)
    country_targets = {}
    for engine, filename in zip(("google", "bing", "yahoo"), provider_files, strict=True):
        with open(filename, encoding="utf-8-sig", newline="") as source:
            rows = list(csv.DictReader(source))
        countries = {row["location_code"]: row for row in rows if row["location_type"] == "Country"}
        for row in rows:
            country = row["country_iso_code"]
            parent = countries.get(row["location_code_parent"])
            if not parent or parent["country_iso_code"] != country or row["location_code"] not in active_ids:
                continue
            kind = row["location_type"]
            if not (kind in region_types or (kind == "County" and country in county_countries)
                    or (kind == "Department" and country in department_countries)):
                continue
            # Google also lists an aggregate of urban markets as a region.
            if row["location_name"] == "India Urban,India":
                continue
            country_name = parent["location_name"]
            name = row["location_name"].removesuffix("," + country_name)
            if name == row["location_name"]:
                raise ValueError(f"Unexpected canonical name: {name}")
            country_targets[country] = (country_name, int(parent["location_code"]))
            locations = records[country].setdefault((name, int(row["location_code"])), [])
            locations.append(engine)
    catalog = {}
    for country, records_for_country in sorted(records.items()):
        groups = defaultdict(dict)
        names = set()
        for (name, location_code), engines in sorted(records_for_country.items()):
            if name in names:
                raise ValueError(f"Conflicting target for {name} in {country}")
            names.add(name)
            groups[tuple(engines)][name] = location_code
        country_name, country_code = country_targets[country]
        catalog[country] = {
            "name": country_name, "locationCode": country_code,
            "groups": [{"engines": engines, "regions": regions} for engines, regions in groups.items()],
        }
    return catalog


if __name__ == "__main__":
    if len(sys.argv) != 5:
        sys.exit(__doc__)
    output = Path(__file__).resolve().parents[1] / "lib/agency/ad-region-catalog.json"
    output.write_text(json.dumps(build(sys.argv[1], sys.argv[2:]), ensure_ascii=False, indent=2) + "\n",
                      encoding="utf-8", newline="\n")
