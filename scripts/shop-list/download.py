"""Downloads every US place that could sell ice cream from Overture's free files.

Usage: python download.py places.jsonl
Reads the newest monthly release, about 75 million places, but only the parts of
the files that cover the US. It needs no key. clean.js decides what is a shop.
"""

import json
import re
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.fs as fs
import pyarrow.parquet as pq

RELEASES = "overturemaps-us-west-2/release"
# Generous on purpose: the app's own filter in clean.js is the strict one
CATEGORY = r"ice_cream|frozen_yog|gelat|shaved_ice|dessert|custard|frozen"
NAME = (
    r"(?i)ice ?cream|gelat|fro-?yo|frozen yog|soft ?serve|sorbet|sherbet|sundae|custard"
    r"|creamery|paleta|paleter|helad|kulfi|shaved? ice|italian ice|water ice"
    r"|sno-?w? ?cone|sno-?w? ?ball|bingsu|dondurma|never.a|raspado|michoacana|scoop"
    r"|baskin|ben (&|and|n) jerry|cold stone|marble slab|dairy queen|carvel|sweet cow"
    r"|handel|(&|and|n) straw|jeni.?s|van leeuwen|graeter|bruster|menchie|pinkberry"
    r"|yogurtland|sweet ?frog|amorino|humphry|mcconnell|ample hills|caffe panna"
    r"|tipsy scoop|andy.?s frozen|kilwin|16 handles|tcby|freeze|orange leaf|h.agen"
)
CHAINS_FILE = Path(__file__).parents[2] / "src/constants/shopChains.js"
COLUMNS = [
    "id",
    "names.primary",
    "taxonomy.primary",
    "addresses",
    "confidence",
    "operating_status",
    "bbox.xmin",
    "bbox.ymin",
    "websites",
]
WEST, EAST, SOUTH, NORTH = -180, -64, 17, 72

s3 = fs.S3FileSystem(anonymous=True, region="us-west-2")


def get_chain_site_pattern():
    """Matches any page on the website of a chain in src/constants/shopChains.js."""
    lists = re.findall(r"\bsites: \[([^\]]+)\]", CHAINS_FILE.read_text("utf-8"))
    sites = [site for found in lists for site in re.findall(r"'([^']+)'", found)]
    if not sites:
        raise ValueError(f"No chain websites found in {CHAINS_FILE}")
    names = "|".join(re.escape(site) for site in sites)
    return rf"(?i)^\s*(https?://)?([^/?#]*\.)?({names})([/:?#]|\s*$)"


# Many chains are filed as burger places or bakeries, like nearly every Culver's, and
# "Culver's" doesn't say ice cream either. Their own website gives them away.
CHAIN_SITE = get_chain_site_pattern()


def is_on_chain_site(websites):
    websites = websites.combine_chunks()
    on_site = pc.match_substring_regex(pc.list_flatten(websites), CHAIN_SITE)
    rows = pc.list_parent_indices(websites).filter(pc.fill_null(on_site, False))
    return pc.is_in(pa.array(range(len(websites)), rows.type), value_set=rows)


def find_files():
    releases = [f.path for f in s3.get_file_info(fs.FileSelector(RELEASES))]
    newest = max(releases)
    folder = fs.FileSelector(f"{newest}/theme=places/type=place")
    print("Release:", newest.rsplit("/", 1)[-1], flush=True)
    return [f.path for f in s3.get_file_info(folder) if f.path.endswith(".parquet")]


def read_metadata(path):
    return path, pq.ParquetFile(s3.open_input_file(path)).metadata


def find_us_parts(path, metadata):
    first = metadata.schema
    columns = {first.column(i).path: i for i in range(metadata.num_columns)}
    x, y = columns["bbox.xmin"], columns["bbox.ymin"]
    for group in range(metadata.num_row_groups):
        lng = metadata.row_group(group).column(x).statistics
        lat = metadata.row_group(group).column(y).statistics
        if lng.min < EAST and lng.max > WEST and lat.min < NORTH and lat.max > SOUTH:
            yield path, metadata, group


def to_place(row):
    address = next(
        (a for a in row["addresses"] or [] if a and a["country"] == "US"), None
    )
    if not address:
        return None
    return {
        "id": row["id"],
        "name": row["names"]["primary"],
        "category": (row["taxonomy"] or {}).get("primary"),
        "street": address["freeform"],
        "city": address["locality"],
        "state": address["region"],
        "lat": row["bbox"]["ymin"],
        "lng": row["bbox"]["xmin"],
        "confidence": row["confidence"],
        "status": row["operating_status"],
        "websites": row["websites"],
    }


def read_part(part, attempts=4):
    path, metadata, group = part
    for attempt in range(1, attempts + 1):
        try:
            file = pq.ParquetFile(
                s3.open_input_file(path), metadata=metadata, pre_buffer=True
            )
            table = file.read_row_group(group, columns=COLUMNS, use_threads=False)
            break
        except OSError:
            # A list with holes would look like closed shops, so never skip a part
            if attempt == attempts:
                raise
    category = pc.struct_field(table["taxonomy"], "primary")
    name = pc.struct_field(table["names"], "primary")
    matches = pc.or_(
        pc.fill_null(pc.match_substring_regex(category, CATEGORY), False),
        pc.fill_null(pc.match_substring_regex(name, NAME), False),
    )
    matches = pc.or_(matches, is_on_chain_site(table["websites"]))
    return [p for p in map(to_place, table.filter(matches).to_pylist()) if p]


def main(output):
    with ThreadPoolExecutor(32) as pool:
        files = list(pool.map(read_metadata, find_files()))
        parts = [part for file in files for part in find_us_parts(*file)]
        print("Parts covering the US:", len(parts), flush=True)
        count = 0
        with open(output, "w", encoding="utf-8") as out:
            for places in pool.map(read_part, parts):
                for place in places:
                    out.write(json.dumps(place) + "\n")
                count += len(places)
    print("Places to check:", count)


if __name__ == "__main__":
    main(sys.argv[1])
